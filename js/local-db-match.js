'use strict';
/* Local osu!.db matcher — replaces the removed directory-picker feature
   (see [[local-download-scan-2026-09]]): Chrome hard-blocks any website
   from being granted a *folder* handle under %AppData%, and that's exactly
   where osu! stable's default install puts everything, including its
   Songs folder. A plain `<input type="file">` pick of a single file is NOT
   subject to that restriction, so instead of asking for the Songs folder
   itself we ask for osu! stable's own "osu!.db" cache file (same
   %localappdata%\osu!\ folder, picked one file at a time) and parse it
   client-side — nothing here is ever uploaded anywhere.

   osu!.db is a private binary format with no official parser library; the
   field layout below is transcribed from the community-documented spec
   (https://github.com/ppy/osu/wiki/Legacy-database-file-structure) and
   cross-checked against real-world parser implementations, since the wiki's
   own field *names* are actively misleading: the field it calls "Beatmap
   ID" is actually the beatmapset id (shared by every difficulty of one
   song — the id this site's whole collection is keyed on), while the field
   it calls "Difficulty ID" is the per-difficulty id nobody here needs. */

const LOCAL_DB_IDS_KEY = 'osu_local_db_ids';
const LOCAL_DB_SYNCED_KEY = 'osu_local_db_synced_at';

let osuLocalDbIds = null; // Set<number> | null until first load/sync

/* Maps downloaded from this site in the browser (2026-12): a web page can't
   look into the osu! folder, so every set the visitor downloads here counts
   as downloaded by itself, with no osu!.db needed. Kept apart from the
   osu!.db list so a new osu!.db pick doesn't forget them. */
const SITE_DL_IDS_KEY = 'osu_site_dl_ids';
function loadSiteDownloadIds() {
    try { const raw = localStorage.getItem(SITE_DL_IDS_KEY); return new Set(raw ? JSON.parse(raw) : []); }
    catch { return new Set(); }
}
function markSiteDownloaded(setId) {
    setId = Number(setId);
    if (!(setId > 0) || window.osuDesktop) return; // the app reads osu! itself
    const ids = loadSiteDownloadIds();
    if (ids.has(setId)) return;
    ids.add(setId);
    try { localStorage.setItem(SITE_DL_IDS_KEY, JSON.stringify(Array.from(ids))); } catch { /* full: this visit only */ }
    loadLocalDbIds().add(setId);
    if (typeof refreshEventPage === 'function') refreshEventPage(); // the event pool marks it 已下載
    if (typeof renderOsuCollection === 'function') {
        clearTimeout(markSiteDownloaded.timer); // a batch download marks many in a row
        markSiteDownloaded.timer = setTimeout(renderOsuCollection, 400);
    }
}

function loadLocalDbIds() {
    if (osuLocalDbIds) return osuLocalDbIds;
    try {
        const raw = localStorage.getItem(LOCAL_DB_IDS_KEY);
        osuLocalDbIds = raw ? new Set(JSON.parse(raw)) : new Set();
    } catch {
        osuLocalDbIds = new Set();
    }
    if (!window.osuDesktop) for (const id of loadSiteDownloadIds()) osuLocalDbIds.add(id);
    return osuLocalDbIds;
}

function isLocalDbMatched(beatmapsetId) {
    return loadLocalDbIds().has(beatmapsetId);
}

// ---- binary reader --------------------------------------------------

// Plain closure-based reader (matches this file's/the site's non-class
// style) over an ArrayBuffer, tracking a moving byte offset.
function makeOsuDbReader(buffer) {
    const view = new DataView(buffer);
    const r = { view, pos: 0 };
    r.byte = () => { const v = view.getUint8(r.pos); r.pos += 1; return v; };
    r.bool = () => r.byte() !== 0;
    r.short = () => { const v = view.getUint16(r.pos, true); r.pos += 2; return v; };
    r.int = () => { const v = view.getInt32(r.pos, true); r.pos += 4; return v; };
    r.long = () => { r.pos += 8; }; // never needed as a value here, just skip
    r.single = () => { const v = view.getFloat32(r.pos, true); r.pos += 4; return v; };
    r.double = () => { const v = view.getFloat64(r.pos, true); r.pos += 8; return v; };
    r.uleb128 = () => {
        let result = 0, shift = 0, b;
        do {
            b = r.byte();
            result |= (b & 0x7f) << shift;
            shift += 7;
        } while (b & 0x80);
        return result >>> 0;
    };
    // String type: 0x00 = absent, 0x0b = ULEB128 length + UTF-8 bytes follow.
    r.string = () => {
        const flag = r.byte();
        if (flag !== 0x0b) return;
        const len = r.uleb128();
        r.pos += len; // never need the text itself, just skip past it
    };
    // the same, but the text itself (ASCII is enough: only used for md5 hashes)
    r.text = () => {
        const flag = r.byte();
        if (flag !== 0x0b) return '';
        const len = r.uleb128();
        let out = '';
        for (let i = 0; i < len; i++) out += String.fromCharCode(view.getUint8(r.pos + i));
        r.pos += len;
        return out;
    };
    return r;
}

// Int-Double (or, post-20250107, Int-Float) pair collection: one per game
// mode, used for per-mod star ratings. We only need to walk past them.
function skipStarRatings(r, useSingle) {
    const count = r.int();
    for (let i = 0; i < count; i++) {
        r.byte(); // 0x08 tag
        r.int();  // mod combo
        r.byte(); // 0x0d (Double) or 0x0c (Single) tag
        useSingle ? r.single() : r.double();
    }
}

function skipTimingPoints(r) {
    const count = r.int();
    for (let i = 0; i < count; i++) { r.double(); r.double(); r.bool(); }
}

// Reads one beatmap entry and returns { setId, beatmapId, md5 }.
function readBeatmapEntry(r, version) {
    if (version < 20191106) r.int(); // legacy per-entry byte-size prefix
    const artist = r.text(); r.string(); const title = r.text(); r.string(); // artist(+unicode), title(+unicode)
    const creator = r.text(); // creator
    const diff = r.text(); // difficulty name
    r.string(); // audio filename
    const md5 = r.text(); // md5 hash (what collection.db lists)
    const file = r.text(); // .osu filename
    r.byte();   // ranked status
    r.short(); r.short(); r.short(); // hitcircles, sliders, spinners
    r.long();   // last modified
    if (version >= 20140609) { r.single(); r.single(); r.single(); r.single(); } // AR CS HP OD
    else { r.byte(); r.byte(); r.byte(); r.byte(); }
    r.double(); // slider velocity
    const useSingleRating = version > 20250107;
    for (let m = 0; m < 4; m++) skipStarRatings(r, useSingleRating); // osu/taiko/ctb/mania
    r.int(); r.int(); r.int(); // drain time, total time, preview time
    skipTimingPoints(r);
    const beatmapId = r.int(); // "Difficulty ID" per the wiki — the per-diff beatmap id
    const beatmapsetId = r.int(); // "Beatmap ID" per the wiki — actually the beatmapset id
    r.int(); // thread id
    r.byte(); r.byte(); r.byte(); r.byte(); // grades (osu/taiko/ctb/mania)
    r.short();  // local beatmap offset
    r.single(); // stack leniency
    const mode = r.byte(); // mode
    r.string(); r.string(); // source, tags
    r.short();  // online offset
    r.string(); // font used for the title
    r.bool();   // unplayed
    r.long();   // last played
    r.bool();   // is osz2
    const folder = r.text(); // folder name (in Songs)
    r.long();   // last checked online
    r.bool(); r.bool(); r.bool(); r.bool(); r.bool(); // ignore sound/skin, disable storyboard/video, visual override
    if (version < 20140609) r.short(); // legacy unknown field
    r.int();   // last modification time
    r.byte();  // mania scroll speed
    return { setId: beatmapsetId, beatmapId, md5, artist, title, creator, version: diff, file, folder, mode };
}

// Parses a whole osu!.db buffer, returning { version, ids: Set<number> }.
// Throws on anything that doesn't look like a real osu!.db — callers should
// never trust a partial result out of a catch block.
function parseOsuDb(buffer) {
    const r = makeOsuDbReader(buffer);
    const version = r.int();
    if (!(version > 20100000 && version < 21000000)) throw new Error('not an osu!.db file');
    r.int();   // folder count
    r.bool();  // account unlocked
    r.long();  // date account unlocked
    r.string(); // player name
    const numBeatmaps = r.int();
    if (!(numBeatmaps >= 0 && numBeatmaps < 1000000)) throw new Error('unexpected beatmap count');
    const ids = new Set();
    // for the app (collection.db, the replay player, 我的 osu! 重播): md5 -> { setId, beatmapId, artist, title, version, folder, file, ... }
    const byMd5 = new Map();
    for (let i = 0; i < numBeatmaps; i++) {
        const e = readBeatmapEntry(r, version);
        if (Number.isInteger(e.setId) && e.setId > 0) ids.add(e.setId);
        if (e.md5) byMd5.set(e.md5, e);
    }
    // After the last entry only the trailing "user permissions" Int should
    // remain — if we've drifted further than that, a field somewhere above
    // didn't match this file's actual layout and nothing downstream of the
    // drift point can be trusted.
    const remaining = r.view.byteLength - r.pos;
    if (remaining < 0 || remaining > 64) throw new Error('did not land at end of file');
    return { version, ids, byMd5 };
}

// ---- UI wiring --------------------------------------------------------

// Native file-picker dialogs can't be pre-filled or navigated by page JS
// (no web API exposes that, by design) — copying the path so the visitor
// can paste it into the dialog's filename field is the closest we can get
// to "jump straight there" without them having to type/remember it.
const LOCAL_DB_PATH = '%localappdata%\\osu!\\osu!.db';

function copyLocalDbPath() {
    const toast = (msg) => { if (typeof showShareToast === 'function') showShareToast(msg); };
    if (!navigator.clipboard || !navigator.clipboard.writeText) { toast(LOCAL_DB_PATH); return; }
    navigator.clipboard.writeText(LOCAL_DB_PATH).then(
        () => toast(t('local_db_path_copied')),
        () => toast(LOCAL_DB_PATH),
    );
}

function handleLocalDbFile(event) {
    const input = event.target;
    const file = input.files && input.files[0];
    input.value = ''; // allow re-picking the same file again later
    if (!file) return;
    const toast = (msg) => { if (typeof showShareToast === 'function') showShareToast(msg); };
    const reader = new FileReader();
    reader.onerror = () => toast(t('local_db_fail'));
    reader.onload = () => {
        let parsed;
        try {
            parsed = parseOsuDb(reader.result);
        } catch (err) {
            console.error('[local-db-match]', err);
            toast(t('local_db_fail'));
            return;
        }
        if (parsed.ids.size === 0) {
            toast(t('local_db_none'));
            return;
        }
        try {
            localStorage.setItem(LOCAL_DB_IDS_KEY, JSON.stringify(Array.from(parsed.ids)));
            localStorage.setItem(LOCAL_DB_SYNCED_KEY, String(Date.now()));
        } catch { /* storage full/unavailable — matching still works for this session */ }
        osuLocalDbIds = null; // osu!.db list + this site's downloads, read again
        loadLocalDbIds();
        toast(t('local_db_done', { n: parsed.ids.size }));
        if (typeof renderOsuCollection === 'function') renderOsuCollection();
        if (typeof refreshEventPage === 'function') refreshEventPage();
    };
    reader.readAsArrayBuffer(file);
}

// ---- desktop app (desktop/): read it straight from the osu! folder -------

/* In the app, window.osuDesktop reads osu!.db itself, so nothing is picked or
   uploaded. Downloaded = in osu!.db, or a set folder in Songs ("123 Artist -
   Title"), or an .osz waiting in Songs for osu! to import (osu! only rewrites
   osu!.db when it closes, so a map downloaded just now is only in Songs).
   Read again whenever the window comes back to the front and osu!.db or Songs
   has changed. */
const osuDesktopDb = window.osuDesktop && window.osuDesktop.dbUrl ? window.osuDesktop : null;
let osuDesktopDbStamp = null;
// osu!lazer's data (window.osuDesktop.lazer, read by the app from a copy of lazer's database), or null
window.osuLazer = async function osuLazer() {
    const D = osuDesktopDb;
    if (!D || !D.lazer) return null;
    const x = await D.lazer().catch(() => null);
    return x && x.found && !x.error ? x : null;
};
/* Every map on this computer, read again only when something changed (shared by everything in the app that needs it):
   osu!stable's osu!.db, plus osu!lazer's maps (entries with .lazer = { key: set key, hash: .osu file hash }).
   A map in both keeps stable's entry. Either may be missing. */
let osuLocalDbCache = null; // { stamp, promise }
window.osuLocalDb = async function osuLocalDb() {
    const D = osuDesktopDb;
    if (!D) return null;
    let stamp = null;
    try { stamp = await D.stamp(); } catch { /* use what we have */ }
    if (!osuLocalDbCache || (stamp && stamp !== osuLocalDbCache.stamp)) {
        const stable = fetch(D.dbUrl()).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`osu!.db ${r.status}`)))).then(parseOsuDb);
        const promise = Promise.all([stable.catch(() => null), window.osuLazer()]).then(([db, lz]) => {
            if (!db && !lz) throw new Error('no osu! found');
            const out = db || { version: 0, ids: new Set(), byMd5: new Map() };
            out.lazerSets = 0;
            if (lz) {
                const sets = new Set();
                for (const [md5, setId, beatmapId, mode, artist, title, creator, version, key, hash] of lz.maps) {
                    sets.add(key);
                    if (setId > 0) out.ids.add(setId);
                    if (!out.byMd5.has(md5)) out.byMd5.set(md5, { setId, beatmapId, md5, artist, title, creator, version, mode, lazer: { key, hash } });
                }
                out.lazerSets = sets.size;
            }
            return out;
        });
        osuLocalDbCache = { stamp, promise };
        promise.catch(() => { if (osuLocalDbCache && osuLocalDbCache.promise === promise) osuLocalDbCache = null; });
    }
    return osuLocalDbCache.promise;
};
async function syncLocalDbFromApp() {
    const D = osuDesktopDb;
    let stamp = null;
    try { stamp = await D.stamp(); } catch { return; }
    if (!stamp || stamp === osuDesktopDbStamp) return;
    osuDesktopDbStamp = stamp;
    const ids = new Set();
    try { for (const id of (await window.osuLocalDb()).ids) ids.add(id); } catch (err) { console.warn('[local-db-match] osu!.db', err); }
    const lead = (name) => { const m = /^(\d+)\s/.exec(name); return m ? Number(m[1]) : 0; };
    try { for (const n of [...(await D.sets()), ...(await D.osz())]) { const id = lead(n); if (id > 0) ids.add(id); } } catch { /* the folder alone is enough */ }
    if (!ids.size) return;
    osuLocalDbIds = ids;
    try {
        localStorage.setItem(LOCAL_DB_IDS_KEY, JSON.stringify(Array.from(ids)));
        localStorage.setItem(LOCAL_DB_SYNCED_KEY, String(Date.now()));
    } catch { /* storage full: still matched for this visit */ }
    if (typeof renderOsuCollection === 'function') renderOsuCollection();
    if (typeof refreshEventPage === 'function') refreshEventPage();
}
if (osuDesktopDb) {
    // the 上傳 osu!.db / 複製路徑 buttons have nothing to do here
    document.addEventListener('DOMContentLoaded', () => {
        for (const b of document.querySelectorAll('[onclick*="osu-local-db-file"], [onclick*="copyLocalDbPath"], .local-db-manual')) b.style.display = 'none';
        syncLocalDbFromApp();
    });
    window.addEventListener('focus', () => syncLocalDbFromApp());
    // lazer imported a map while the app is open (it keeps no Songs folder to look at)
    if (osuDesktopDb.onLazerChange) osuDesktopDb.onLazerChange(() => syncLocalDbFromApp());
}
