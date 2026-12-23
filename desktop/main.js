'use strict';
/* Hanabi desktop app (the site was called osu! 歌曲收藏 until 2026-12).

   The window shows the website itself (the live site, or --site=<url> while
   developing), so the site stays the one place features are built. What the
   app adds is a small, read-only bridge to the visitor's own osu! folder
   (preload.js -> window.osuDesktop), which a website can't reach: Chrome
   refuses a site any folder under AppData, where osu!stable lives.

   The bridge only reads, and only inside the osu! folder:
   - osu-local://songs/<set folder>/<file> serves a file from Songs
   - osu-local://osu/osu!.db serves osu!'s beatmap list (which sets are downloaded); also collection.db and scores.db
   - osu-local://skins/<skin folder>/<file> serves a file from Skins (the replay player uses the visitor's skins)
   - osu-local://replays/<r|export>/<file>.osr serves a replay from Data\r (osu!'s own) or Replays (exported with F2)
   - ipc 'osu:*' lists the set folders and a set's files, and when osu!.db / Songs last changed
   The one thing the app puts in the osu! folder: a beatmap .osz downloaded from the site goes into Songs, where
   osu! imports it itself (on start; if osu! is running, the app opens the file with it, like a double-click).
   It never changes osu!'s own files.

   osu!lazer (when installed), also read only:
   - its database client.realm is copied into the app's own folder and only the copy is opened (read-only)
   - osu-local://lazer/<sha-256> serves one of lazer's files (maps, music, skins, replays); also replays/lazer/<sha-256>
   - a downloaded .osz meant for lazer waits in <app data>/lazer-inbox and is opened with lazer while lazer runs
     (lazer imports it itself); it is removed once lazer has the set. */
const { app, BrowserWindow, WebContentsView, ipcMain, protocol, net, shell, dialog, session } = require('electron');
const path = require('node:path');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const { pathToFileURL } = require('node:url');

const LIVE = 'https://osu.hanabirn.xyz';
// The app was renamed (productName Hanabi), but it keeps the folder it has always used for the visitor's login,
// settings and collection.db backups, so nothing is lost. Must run before anything reads userData.
app.setPath('userData', path.join(app.getPath('appData'), 'osu! 歌曲收藏'));
const arg = (name) => { const a = process.argv.find((x) => x.startsWith(`--${name}=`)); return a ? a.slice(name.length + 3) : null; };
const SITE = new URL(arg('site') || LIVE).origin;
// only the site stays inside the window
const INSIDE = new Set([SITE]);

// ---------- signing in with osu! ----------
// osu!'s sign-in page has a Cloudflare check that a window inside an app doesn't pass (and an osu! password is better
// typed in the visitor's own browser anyway). So "osu! 登入" opens in the browser with a one-time nonce; when it's done,
// app-login.html there opens osu-collection://login#<login>&app=<nonce>, and the app takes it only with that nonce.
const LINK = 'osu-collection';
const pendingLogins = new Map(); // nonce -> when (any sign-in started in the last hour counts: the visitor may click twice)
function startLogin() {
    const nonce = crypto.randomBytes(16).toString('hex');
    pendingLogins.set(nonce, Date.now());
    // always on the live site: osu! sends the visitor back there (also while the window shows a --site=localhost copy)
    shell.openExternal(`${LIVE}/.netlify/functions/osu-login?app=${nonce}`);
}
function finishLogin(url) {
    let u; try { u = new URL(url); } catch { return; }
    if (u.protocol !== `${LINK}:` || u.hostname !== 'login') return;
    const q = new URLSearchParams(u.hash.slice(1));
    const at = pendingLogins.get(q.get('app') || '');
    const ok = at && Date.now() - at < 3600e3 && /^\d+$/.test(q.get('osu_login') || '');
    const win = BrowserWindow.getAllWindows()[0];
    if (!ok || !win) return;
    pendingLogins.clear();
    q.delete('app');
    // the page reads #osu_login=... on load (js/osu.js checkOsuLoginFromUrl), as after a sign-in on the website.
    // Through a blank page: from the site's own home page, a URL that only adds a #... would not load the page again.
    const target = `${SITE}/#${q.toString()}`;
    win.loadURL('about:blank').then(() => win.loadURL(target), () => win.loadURL(target));
    if (win.isMinimized()) win.restore();
    win.focus();
}
const isLoginUrl = (url) => { try { const u = new URL(url); return u.origin === SITE && u.pathname === '/.netlify/functions/osu-login'; } catch { return false; } };

// ---------- settings (the osu! folder, if the visitor picked one; the window size) ----------
const SETTINGS = () => path.join(app.getPath('userData'), 'settings.json');
let settings = {};
async function loadSettings() { try { settings = JSON.parse(await fs.readFile(SETTINGS(), 'utf8')); } catch { settings = {}; } }
async function saveSettings() { try { await fs.writeFile(SETTINGS(), JSON.stringify(settings, null, 2)); } catch { /* read-only profile: keep it in memory */ } }

// ---------- finding osu! ----------
const exists = async (p) => { try { await fs.access(p); return true; } catch { return false; } };
const isOsuDir = async (d) => !!d && ((await exists(path.join(d, 'osu!.exe'))) || (await exists(path.join(d, 'osu!.db'))));
// stable keeps the songs folder in osu!.<user>.cfg as BeatmapDirectory (relative to the osu! folder, or a full path)
async function songsDirOf(osuDir) {
    let dir = 'Songs';
    try {
        for (const f of await fs.readdir(osuDir)) {
            if (!/^osu!\..+\.cfg$/i.test(f) || /^osu!\.cfg$/i.test(f)) continue;
            const m = /^BeatmapDirectory\s*=\s*(.+?)\s*$/m.exec(await fs.readFile(path.join(osuDir, f), 'utf8'));
            if (m) { dir = m[1]; break; }
        }
    } catch { /* default */ }
    const full = path.resolve(osuDir, dir);
    return (await exists(full)) ? full : null;
}
let osu = null; // { dir, songs }
async function findOsu() {
    // --osu=<folder> while developing: try things on a copy instead of the real osu! folder
    const tries = [arg('osu'), settings.osuDir, process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'osu!'), 'C:\\osu!', 'D:\\osu!', 'C:\\Program Files\\osu!', 'C:\\Program Files (x86)\\osu!'];
    for (const d of tries) if (await isOsuDir(d)) { const songs = await songsDirOf(d); if (songs) return { dir: d, songs }; }
    return null;
}
const info = () => ({ found: !!osu, dir: osu ? osu.dir : null, songs: osu ? osu.songs : null, version: app.getVersion() });

// a path inside Songs, or null (no "..", no absolute paths, no way out of the folder)
function inSongs(...parts) {
    if (!osu) return null;
    const p = path.resolve(osu.songs, ...parts);
    const rel = path.relative(osu.songs, p);
    return rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? p : null;
}

// a path inside one of the osu! folder's own sub folders (Skins, Data\r, Replays), or null
function inOsu(sub, ...parts) {
    if (!osu) return null;
    const root = path.join(osu.dir, sub);
    const p = path.resolve(root, ...parts);
    const rel = path.relative(root, p);
    return rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? p : null;
}
// the files under a folder, as "a.png" / "sub/b.png" (a few levels deep, and not without end)
async function listDeep(dir, depth = 3, out = [], pre = '') {
    let list = [];
    try { list = await fs.readdir(dir, { withFileTypes: true }); } catch { return out; }
    for (const d of list) {
        if (out.length >= 4000) break;
        if (d.isFile()) out.push(pre + d.name);
        else if (d.isDirectory() && depth > 1) await listDeep(path.join(dir, d.name), depth - 1, out, `${pre}${d.name}/`);
    }
    return out;
}
const REPLAY_DIRS = { r: path.join('Data', 'r'), export: 'Replays' };

// ---------- osu!lazer ----------
// lazer keeps everything in one Realm database (client.realm) and stores files under their SHA-256
// (files/<a>/<ab>/<hash>). The app never opens lazer's own database: it copies it into its own folder
// and opens the copy read-only, so lazer's file can't be changed or upgraded by us.
let lazer = null; // { dir, exe }
async function findLazer() {
    const appdata = process.env.APPDATA ? path.join(process.env.APPDATA, 'osu') : null;
    const tries = [arg('lazer'), settings.lazerDir, appdata];
    let dir = null;
    for (const d of tries) {
        if (!d) continue;
        // storage.ini in the usual folder may point lazer's data somewhere else
        try {
            const m = /^FullPath\s*=\s*(.+?)\s*$/m.exec(await fs.readFile(path.join(d, 'storage.ini'), 'utf8'));
            if (m && (await exists(path.join(m[1], 'client.realm')))) { dir = m[1]; break; }
        } catch { /* no storage.ini */ }
        if (await exists(path.join(d, 'client.realm'))) { dir = d; break; }
    }
    if (!dir) return null;
    const exes = [settings.lazerExe, process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'osulazer', 'current', 'osu!.exe')];
    let exe = null;
    for (const x of exes) if (x && (await exists(x))) { exe = x; break; }
    return { dir, exe };
}
const LAZER_COPY = () => path.join(app.getPath('userData'), 'lazer', 'client.realm');
// Changes whenever lazer saves anything. Not the file's modified time: lazer (Realm) writes into the open file through
// memory, and Windows leaves that time alone until lazer closes. Realm's first 24 bytes hold where the newest data
// starts (two slots and which one is current), rewritten on every save, so they are the stamp.
const lazerStamp = async () => {
    let fh = null;
    try {
        fh = await fs.open(path.join(lazer.dir, 'client.realm'), 'r');
        const b = Buffer.alloc(24);
        await fh.read(b, 0, 24, 0);
        return `${b.toString('hex')}:${(await fh.stat()).size}`;
    } catch { return ''; } finally { if (fh) await fh.close().catch(() => {}); }
};
// a lazer file by its hash, or null
const lazerFile = (hash) => (lazer && /^[0-9a-f]{64}$/.test(hash) ? path.join(lazer.dir, 'files', hash[0], hash.slice(0, 2), hash) : null);
// lazer's mods (acronyms) as osu!stable's mod bits, for the parts of the site that show stable mods
const MOD_BITS = { NF: 1, EZ: 2, TD: 4, HD: 8, HR: 16, SD: 32, DT: 64, RX: 128, HT: 256, NC: 512 | 64, FL: 1024, AT: 2048, SO: 4096, AP: 8192, PF: 16384 | 32,
    '4K': 32768, '5K': 65536, '6K': 131072, '7K': 262144, '8K': 524288, FI: 1048576, RD: 2097152, CN: 4194304, TP: 8388608, '9K': 16777216, CO: 33554432,
    '1K': 67108864, '3K': 134217728, '2K': 268435456, SV2: 536870912, MR: 1073741824 };
const RANKS = ['D', 'C', 'B', 'A', 'S', 'SH', 'X', 'XH']; // lazer's ScoreRank: F = -1, D = 0 … XH = 7
const json = (s) => { try { return JSON.parse(s || 'null'); } catch { return null; } };
// lazer's hit counts as stable's six (300 100 50 geki katu miss), per mode
function lazerCounts(mode, st) {
    const g = (k) => (st && st[k]) || 0;
    if (mode === 3) return [g('great'), g('ok'), g('meh'), g('perfect'), g('good'), g('miss')];
    if (mode === 2) return [g('great'), g('large_tick_hit'), g('small_tick_hit'), 0, g('small_tick_miss'), g('miss') + g('large_tick_miss')];
    if (mode === 1) return [g('great'), g('ok'), 0, 0, 0, g('miss')];
    return [g('great'), g('ok'), g('meh'), 0, 0, g('miss')];
}
let lazerCache = null; // { stamp, data, files: Map setKey -> [[name, hash]], skins: Map name -> [[name, hash]] }
let lazerReading = null;
async function readLazer() {
    const stamp = await lazerStamp();
    if (lazerCache && lazerCache.stamp === stamp) return lazerCache;
    if (lazerReading) return lazerReading;
    lazerReading = (async () => {
        const copy = LAZER_COPY();
        await fs.mkdir(path.dirname(copy), { recursive: true });
        // a fresh copy (and none of the lock files Realm made beside the last one)
        for (const f of await fs.readdir(path.dirname(copy))) await fs.rm(path.join(path.dirname(copy), f), { recursive: true, force: true });
        await fs.copyFile(path.join(lazer.dir, 'client.realm'), copy);
        const Realm = require('realm');
        const r = await Realm.open({ path: copy, readOnly: true });
        try {
            const maps = [], files = new Map(), skins = new Map(), scores = [], collections = [];
            for (const s of r.objects('BeatmapSet').filtered('DeletePending == false')) {
                const key = String(s.ID);
                files.set(key, s.Files.map((f) => [f.Filename, f.File ? f.File.Hash : '']));
                for (const b of s.Beatmaps) {
                    if (!b.MD5Hash) continue;
                    const m = b.Metadata || {};
                    // [md5, setId, beatmapId, mode, artist, title, creator, difficulty, set key, .osu file hash]
                    maps.push([b.MD5Hash, s.OnlineID > 0 ? s.OnlineID : 0, b.OnlineID > 0 ? b.OnlineID : 0, b.Ruleset ? b.Ruleset.OnlineID : 0,
                        m.Artist || '', m.Title || '', (m.Author && m.Author.Username) || '', b.DifficultyName || '', key, b.Hash || '']);
                }
            }
            for (const s of r.objects('Score').filtered('DeletePending == false')) {
                const rep = s.Files.find((f) => /\.osr$/i.test(f.Filename) && f.File);
                const mode = s.Ruleset ? s.Ruleset.OnlineID : 0;
                const st = json(s.Statistics);
                const c = lazerCounts(mode, st);
                const mods = (json(s.Mods) || []).map((m) => m && m.acronym).filter(Boolean);
                const bits = mods.reduce((a, m) => a | (MOD_BITS[m] || 0), 0) >>> 0;
                const fc = c[5] === 0 && !(st && st.large_tick_miss) ? 1 : 0;
                const bm = s.BeatmapInfo;
                // like a stable replay row (see replayIndex), plus lazer's own accuracy and grade
                scores.push([rep ? `lazer/${rep.File.Hash}` : '', mode, (bm && bm.MD5Hash) || '', (s.User && s.User.Username) || '', ...c,
                    Number(s.TotalScore) || 0, s.MaxCombo || 0, fc, bits, s.Date ? s.Date.getTime() : 0,
                    { lazer: 1, acc: s.Accuracy, rank: s.Rank >= 0 ? RANKS[s.Rank] || 'D' : 'F', mods, online: Number(s.OnlineID) > 0 ? String(s.OnlineID) : '',
                        legacyOnline: Number(s.LegacyOnlineID) > 0 ? String(s.LegacyOnlineID) : '', beatmapId: bm && bm.OnlineID > 0 ? bm.OnlineID : 0, pp: s.PP || 0 }]);
            }
            for (const k of r.objects('Skin').filtered('DeletePending == false')) {
                if (!k.Files.length) continue; // lazer's own built-in skins have no files
                skins.set(k.Name, k.Files.map((f) => [f.Filename, f.File ? f.File.Hash : '']));
            }
            for (const c of r.objects('BeatmapCollection')) collections.push({ name: c.Name, md5s: [...c.BeatmapMD5Hashes] });
            return { stamp, files, skins, data: { found: true, stamp, maps, scores, skins: [...skins.keys()], collections } };
        } finally { r.close(); }
    })().then((c) => { lazerCache = c; afterLazerRead(); return c; }).finally(() => { lazerReading = null; });
    return lazerReading;
}

// ---------- the bridge ----------
const fromSite = (e) => { try { return new URL(e.senderFrame.url).origin === SITE; } catch { return false; } };
ipcMain.handle('osu:info', (e) => (fromSite(e) ? info() : null));
ipcMain.handle('osu:sets', async (e) => {
    if (!fromSite(e) || !osu) return [];
    const out = [];
    for (const d of await fs.readdir(osu.songs, { withFileTypes: true })) if (d.isDirectory()) out.push(d.name);
    return out;
});
// .osz files waiting in Songs for osu! to import them (downloaded, not in osu!.db yet)
ipcMain.handle('osu:osz', async (e) => {
    if (!fromSite(e) || !osu) return [];
    try { return (await fs.readdir(osu.songs, { withFileTypes: true })).filter((d) => d.isFile() && /\.osz$/i.test(d.name)).map((d) => d.name); } catch { return []; }
});
ipcMain.handle('osu:files', async (e, set, deep) => {
    const dir = fromSite(e) && typeof set === 'string' ? inSongs(set) : null; if (!dir) return [];
    if (deep) return listDeep(dir); // the replay player: backgrounds and videos may sit in a sub folder
    try { return (await fs.readdir(dir, { withFileTypes: true })).filter((d) => d.isFile()).map((d) => d.name); } catch { return []; }
});
// ---------- skins (the replay player can use the visitor's own) ----------
ipcMain.handle('osu:skins', async (e) => {
    if (!fromSite(e) || !osu) return [];
    try { return (await fs.readdir(path.join(osu.dir, 'Skins'), { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name); } catch { return []; }
});
ipcMain.handle('osu:skinFiles', async (e, name) => {
    const dir = fromSite(e) && typeof name === 'string' ? inOsu('Skins', name) : null;
    return dir ? listDeep(dir) : [];
});
// ---------- replays ----------
// stable's (Data\r, Replays) and lazer's (every lazer score that has its replay)
ipcMain.handle('osu:replays', async (e) => {
    if (!fromSite(e)) return [];
    const out = osu ? await replayIndex() : [];
    if (lazer) { try { for (const s of (await readLazer()).data.scores) if (s[0]) out.push(s); } catch (err) { console.warn('[lazer]', err.message); } }
    return out;
});
// when osu!.db, the Songs folder and lazer's database last changed: the page reads them again only then
ipcMain.handle('osu:stamp', async (e) => {
    if (!fromSite(e) || (!osu && !lazer)) return null;
    const t = async (p) => { try { return (await fs.stat(p)).mtimeMs; } catch { return 0; } };
    return `${osu ? await t(path.join(osu.dir, 'osu!.db')) : 0}:${osu ? await t(osu.songs) : 0}:${lazer ? await lazerStamp() : ''}`;
});
// ---------- osu!lazer ----------
ipcMain.handle('lazer:info', async (e) => (fromSite(e) ? { found: !!lazer, dir: lazer ? lazer.dir : null, exe: !!(lazer && lazer.exe), stable: !!osu, target: oszTarget(), waiting: await inboxFiles().then((l) => l.length) } : null));
// { found, stamp, maps: [[md5, setId, beatmapId, mode, artist, title, creator, difficulty, set key, .osu hash]], scores, skins: [names], collections }
ipcMain.handle('lazer:data', async (e) => {
    if (!fromSite(e) || !lazer) return { found: false };
    try { return (await readLazer()).data; } catch (err) { return { found: true, error: String(err.message || err) }; }
});
ipcMain.handle('lazer:setFiles', async (e, key) => (fromSite(e) && lazer && typeof key === 'string' ? ((await readLazer()).files.get(key) || []) : []));
ipcMain.handle('lazer:skinFiles', async (e, name) => (fromSite(e) && lazer && typeof name === 'string' ? ((await readLazer()).skins.get(name) || []) : []));
// where a beatmap downloaded in the app goes: 'stable' (Songs), 'lazer' or 'both'
ipcMain.handle('lazer:setTarget', async (e, v) => {
    if (!fromSite(e) || !['stable', 'lazer', 'both'].includes(v)) return oszTarget();
    settings.oszTarget = v; await saveSettings();
    return oszTarget();
});
// ---------- osu!'s collections (collection.db) ----------
// Written only with osu! closed (osu! rewrites the file when it exits), after a copy of the old file goes to
// <app data>/backups (the last 10 are kept). The new file is checked first, written beside it, then swapped in.
const BACKUPS = () => path.join(app.getPath('userData'), 'backups');
const COLLECTION = () => path.join(osu.dir, 'collection.db');
// throws unless buf is a whole, well-formed collection.db
function checkCollectionDb(buf) {
    let p = 0;
    const int = () => { if (p + 4 > buf.length) throw new Error('short'); const v = buf.readInt32LE(p); p += 4; return v; };
    const str = () => {
        const f = buf[p++]; if (f === 0x00) return; if (f !== 0x0b) throw new Error('bad string');
        let len = 0, shift = 0, b; do { b = buf[p++]; len |= (b & 0x7f) << shift; shift += 7; } while (b & 0x80);
        p += len; if (p > buf.length) throw new Error('short');
    };
    const version = int(); if (!(version > 20000000 && version < 30000000)) throw new Error('version');
    const n = int(); if (n < 0 || n > 100000) throw new Error('count');
    for (let i = 0; i < n; i++) { str(); const m = int(); if (m < 0 || m > 1000000) throw new Error('count'); for (let j = 0; j < m; j++) str(); }
    if (p !== buf.length) throw new Error('trailing bytes');
}
const stamp = () => new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15); // 20261205-093012
async function backupCollection() {
    if (!(await exists(COLLECTION()))) return null;
    await fs.mkdir(BACKUPS(), { recursive: true });
    const name = `collection-${stamp()}.db`;
    await fs.copyFile(COLLECTION(), path.join(BACKUPS(), name));
    const all = (await fs.readdir(BACKUPS())).filter((f) => /^collection-\d{8}-\d{6}\.db$/.test(f)).sort();
    for (const old of all.slice(0, Math.max(0, all.length - 10))) await fs.rm(path.join(BACKUPS(), old), { force: true });
    return name;
}
async function writeCollection(buf) {
    checkCollectionDb(buf);
    const backup = await backupCollection();
    const tmp = COLLECTION() + '.new';
    await fs.writeFile(tmp, buf);
    await fs.rename(tmp, COLLECTION());
    settings.lastCollectionWrite = Date.now(); await saveSettings();
    return backup;
}
ipcMain.handle('osu:running', async (e) => (fromSite(e) ? (await osuRunning()).stable : null)); // stable only: lazer doesn't use collection.db
ipcMain.handle('osu:writeCollection', async (e, bytes) => {
    if (!fromSite(e) || !osu) return { ok: false, error: 'no-osu' };
    if ((await osuRunning()).stable) return { ok: false, error: 'running' };
    try { return { ok: true, backup: await writeCollection(Buffer.from(bytes)) }; } catch (err) { return { ok: false, error: String(err.message || err) }; }
});
ipcMain.handle('osu:backups', async (e) => {
    if (!fromSite(e)) return null;
    let list = [];
    try { list = (await fs.readdir(BACKUPS())).filter((f) => /^collection-\d{8}-\d{6}\.db$/.test(f)).sort().reverse(); } catch { /* none yet */ }
    return { list, lastWrite: settings.lastCollectionWrite || 0 };
});
ipcMain.handle('osu:restoreCollection', async (e, name) => {
    if (!fromSite(e) || !osu || typeof name !== 'string' || !/^collection-\d{8}-\d{6}\.db$/.test(name)) return { ok: false, error: 'bad' };
    if ((await osuRunning()).stable) return { ok: false, error: 'running' };
    try { return { ok: true, backup: await writeCollection(await fs.readFile(path.join(BACKUPS(), name))) }; } catch (err) { return { ok: false, error: String(err.message || err) }; }
});

// the site starts / ends a batch download: hand the files to osu! together at the end
ipcMain.handle('osu:hold', (e, on) => { if (fromSite(e)) holdImports(!!on); });
ipcMain.handle('osu:pick', async (e) => {
    if (!fromSite(e)) return null;
    const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { title: 'osu!', properties: ['openDirectory'] });
    if (r.canceled || !r.filePaths[0]) return info();
    const d = r.filePaths[0];
    // the osu! folder, or its Songs folder
    const base = (await isOsuDir(d)) ? d : (await isOsuDir(path.dirname(d))) ? path.dirname(d) : null;
    if (base) { const songs = await songsDirOf(base); if (songs) { osu = { dir: base, songs }; settings.osuDir = base; await saveSettings(); } }
    return info();
});

// files in the osu! folder itself the site may read
const OSU_FILES = new Set(['osu!.db', 'collection.db', 'scores.db']);
// osu-local://<host>/... -> a file, or null
function localFile(host, parts) {
    if (host === 'songs') return inSongs(...parts);
    if (host === 'osu') return osu && parts.length === 1 && OSU_FILES.has(parts[0].toLowerCase()) ? path.join(osu.dir, parts[0]) : null;
    if (host === 'skins') return inOsu('Skins', ...parts);
    if (host === 'replays') {
        if (parts.length === 2 && parts[0] === 'lazer') return lazerFile(parts[1]);
        return parts.length === 2 && REPLAY_DIRS[parts[0]] && /\.osr$/i.test(parts[1]) ? inOsu(REPLAY_DIRS[parts[0]], parts[1]) : null;
    }
    if (host === 'lazer') return parts.length === 1 ? lazerFile(parts[0]) : null; // osu-local://lazer/<sha-256>
    return null;
}
protocol.registerSchemesAsPrivileged([{ scheme: 'osu-local', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);
function serveLocal() {
    protocol.handle('osu-local', async (req) => {
        const u = new URL(req.url);
        const parts = u.pathname.split('/').filter(Boolean).map(decodeURIComponent);
        const file = localFile(u.hostname, parts);
        if (!file) return new Response('not found', { status: 404 });
        const res = await net.fetch(pathToFileURL(file).toString());
        const h = new Headers(res.headers); h.set('Access-Control-Allow-Origin', SITE);
        return new Response(res.body, { status: res.status, headers: h });
    });
}

// ---------- the window ----------
// A beatmap downloaded from the site (js/osu.js fetchBeatmapsetBlob names it "<set id> Artist - Title.osz" in the app)
// goes to osu! without a save dialog: into stable's Songs, to lazer, or both (the visitor's choice when both are
// installed). Anything else is saved the usual way.
const oszTarget = () => {
    const want = settings.oszTarget;
    if (osu && lazer && lazer.exe) return ['stable', 'lazer', 'both'].includes(want) ? want : 'stable';
    return osu ? 'stable' : lazer && lazer.exe ? 'lazer' : null;
};
// lazer has no Songs folder: its maps wait in <app data>/lazer-inbox until lazer is running, then are opened with it
// (lazer imports a file passed to it, also when it is already open). Removed once lazer has the set.
const INBOX = () => path.join(app.getPath('userData'), 'lazer-inbox');
async function inboxFiles() { try { return (await fs.readdir(INBOX())).filter((n) => /\.osz$/i.test(n)); } catch { return []; } }
const freePath = (dir, name) => {
    let dest = path.join(dir, name);
    for (let i = 2; require('node:fs').existsSync(dest); i++) dest = path.join(dir, name.replace(/\.osz$/i, ` (${i}).osz`));
    return dest;
};
function handleDownloads() {
    session.defaultSession.on('will-download', (e, item) => {
        const name = path.basename(item.getFilename());
        const target = oszTarget();
        if (!target || !/\.osz$/i.test(name)) return;
        const toLazer = target !== 'stable';
        let dest;
        if (target === 'lazer') { require('node:fs').mkdirSync(INBOX(), { recursive: true }); dest = freePath(INBOX(), name); }
        else dest = freePath(osu.songs, name);
        item.setSavePath(dest);
        // osu! only looks at Songs when it starts (or F5 in song select). If it's running, the file is opened with it,
        // as a double-click would: the running osu! imports it right away. During a batch download they wait for the end.
        item.once('done', async (ev, state) => {
            if (state !== 'completed') return;
            if (target !== 'lazer') toImport.push(dest);
            if (toLazer) {
                if (target === 'both') { try { await fs.mkdir(INBOX(), { recursive: true }); await fs.copyFile(dest, freePath(INBOX(), name)); } catch { /* stable still has it */ } }
                lazerPending = true;
            }
            if (!holding) importNow();
        });
    });
}
// downloaded .osz files not handed to stable yet; holding = the site is in the middle of a batch download
let toImport = [];
let lazerPending = false;
let holding = false;
const spawnDetached = (exe, args) => { try { require('node:child_process').spawn(exe, args, { detached: true, stdio: 'ignore', windowsHide: false }).unref(); return true; } catch { return false; } };
async function importNow() {
    const files = toImport; toImport = [];
    const run = await osuRunning();
    // stable: opened with stable itself (not with whatever .osz files open with: that may be lazer, which would
    // take the file out of Songs). Closed: they wait in Songs for its next start.
    if (files.length && run.stable) {
        const exe = path.join(osu.dir, 'osu!.exe');
        for (const f of files) { if (!spawnDetached(exe, [f])) shell.openPath(f); await new Promise((r) => setTimeout(r, 400)); }
    }
    if (lazerPending || (await inboxFiles()).length) sendToLazer(run.lazer);
}
// the lazer inbox: handed to lazer while it runs (checked every 15 s while anything waits)
let inboxTimer = null;
const sentToLazer = new Set();
async function sendToLazer(running) {
    clearTimeout(inboxTimer);
    await afterLazerRead(); // sets lazer already has need nothing
    const names = await inboxFiles();
    if (!names.length || !lazer || !lazer.exe) { lazerPending = false; return; }
    if (running === undefined) running = (await osuRunning()).lazer;
    const fresh = names.filter((n) => !sentToLazer.has(n));
    if (running && fresh.length) {
        fresh.forEach((n) => sentToLazer.add(n));
        spawnDetached(lazer.exe, fresh.map((n) => path.join(INBOX(), n)));
    }
    lazerPending = false;
    inboxTimer = setTimeout(() => sendToLazer(), 15000);
}
// after each read of lazer's database: files of sets lazer now has are done
async function afterLazerRead() {
    if (!lazerCache) return;
    const have = new Set(lazerCache.data.maps.map((m) => m[1]).filter(Boolean));
    for (const n of await inboxFiles()) {
        const id = Number((/^(\d+)\s/.exec(n) || [])[1]);
        if (id && have.has(id)) { await fs.rm(path.join(INBOX(), n), { force: true }); sentToLazer.delete(n); }
    }
}
let releaseTimer = null;
function holdImports(on) {
    clearTimeout(releaseTimer);
    if (on) { holding = true; return; }
    // a moment for the last file of the run to finish saving, so osu! gets them all in one go
    releaseTimer = setTimeout(() => { holding = false; importNow(); }, 1500);
}
// Which osu! is running. Both are "osu!.exe": told apart by where the program is. A copy whose path can't be read
// counts as stable (so collection.db is never written while some osu! might have it open).
const pidPath = new Map(); // process id -> program path ('?' when it can't be read), so PowerShell runs once per process
const run = (exe, args) => new Promise((res) => require('node:child_process').execFile(exe, args, { windowsHide: true, timeout: 8000 }, (err, out) => res(err ? null : String(out || ''))));
async function osuRunning() {
    // tasklist is quick: the ids of every osu!.exe (checked every 2 s while the collection dialog is open)
    const list = await run('tasklist', ['/FI', 'IMAGENAME eq osu!.exe', '/FO', 'CSV', '/NH']);
    if (list == null) return { stable: false, lazer: false };
    const pids = [...list.matchAll(/^"osu!\.exe","(\d+)"/gim)].map((m) => m[1]);
    if (!pids.length) return { stable: false, lazer: false };
    const unknown = pids.filter((p) => !pidPath.has(p));
    if (unknown.length) {
        const ps = `Get-Process -Id ${unknown.join(',')} -ErrorAction SilentlyContinue | ForEach-Object { "$($_.Id)|$($_.Path)" }`;
        const out = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps]);
        for (const p of unknown) pidPath.set(p, '?');
        for (const line of String(out || '').split(/\r?\n/)) { const m = /^(\d+)\|(.*)$/.exec(line.trim()); if (m && m[2]) pidPath.set(m[1], m[2]); }
    }
    for (const p of [...pidPath.keys()]) if (!pids.includes(p)) pidPath.delete(p);
    const lazerDir = lazer && lazer.exe ? path.dirname(path.dirname(lazer.exe)).toLowerCase() : null; // …\osulazer
    const isLazer = (p) => p !== '?' && ((lazerDir && p.toLowerCase().startsWith(lazerDir)) || /\\osulazer\\/i.test(p));
    const paths = pids.map((p) => pidPath.get(p));
    return { stable: paths.some((p) => !isLazer(p)), lazer: paths.some(isLazer) };
}

// ---------- replays: a list of every replay in Data\r and Replays ----------
// Each .osr starts with a short header (mode, map MD5, player, counts, score, mods, date); only that is read.
// The list is kept in <app data>/replay-index.json, so after the first time only new files are read.
const INDEX = () => path.join(app.getPath('userData'), 'replay-index.json');
let index = null; // key "r/<file>" -> [size, mode, mapMd5, player, n300, n100, n50, geki, katu, miss, score, combo, perfect, mods, ms]
async function readReplayHead(file) {
    const fh = await fs.open(file, 'r');
    try {
        const buf = Buffer.alloc(1024);
        const { bytesRead } = await fh.read(buf, 0, 1024, 0);
        let p = 0;
        const need = (n) => { if (p + n > bytesRead) throw new Error('short'); };
        const byte = () => { need(1); return buf[p++]; };
        const short = () => { need(2); const v = buf.readUInt16LE(p); p += 2; return v; };
        const int = () => { need(4); const v = buf.readInt32LE(p); p += 4; return v; };
        const uleb = () => { let n = 0, shift = 0, b; do { b = byte(); n += (b & 0x7f) * 2 ** shift; shift += 7; } while (b & 0x80); return n; };
        const str = () => { const f = byte(); if (f === 0) return ''; if (f !== 0x0b) throw new Error('bad string'); const n = uleb(); need(n); const v = buf.toString('utf8', p, p + n); p += n; return v; };
        const mode = byte(); int(); // game version
        const md5 = str(); const player = str(); str(); // replay md5
        const c = [short(), short(), short(), short(), short(), short()];
        const score = int(); const combo = short(); const perfect = byte(); const mods = int() >>> 0;
        // the life bar graph may be long: read its length, then the date just after it
        let at;
        const f = byte();
        if (f === 0) at = p; else { const n = uleb(); at = p + n; }
        const t = Buffer.alloc(8);
        await fh.read(t, 0, 8, at);
        const ticks = t.readBigInt64LE(0);
        const ms = Number((ticks - 621355968000000000n) / 10000n);
        if (mode > 3 || !/^[0-9a-f]{32}$/.test(md5)) throw new Error('not a replay');
        return [mode, md5, player, ...c, score, combo, perfect, mods, ms];
    } finally { await fh.close(); }
}
let indexing = null;
function replayIndex() {
    if (!indexing) indexing = buildIndex().finally(() => { indexing = null; });
    return indexing;
}
async function buildIndex() {
    if (!index) { try { index = JSON.parse(await fs.readFile(INDEX(), 'utf8')); } catch { index = {}; } }
    const seen = new Set();
    let changed = false;
    for (const [key, sub] of Object.entries(REPLAY_DIRS)) {
        const dir = path.join(osu.dir, sub);
        let names = [];
        try { names = (await fs.readdir(dir)).filter((n) => /\.osr$/i.test(n)); } catch { continue; }
        const todo = [];
        for (const n of names) { const k = `${key}/${n}`; seen.add(k); if (!index[k]) todo.push(k); }
        // a few at a time
        for (let i = 0; i < todo.length; i += 32) {
            await Promise.all(todo.slice(i, i + 32).map(async (k) => {
                try { index[k] = await readReplayHead(path.join(dir, k.slice(k.indexOf('/') + 1))); } catch { index[k] = 0; } // 0: not readable, skip next time
                changed = true;
            }));
        }
    }
    for (const k of Object.keys(index)) if (!seen.has(k)) { delete index[k]; changed = true; }
    if (changed) { try { await fs.writeFile(INDEX(), JSON.stringify(index)); } catch { /* keep it in memory */ } }
    const out = [];
    for (const [k, v] of Object.entries(index)) if (v) out.push([k, ...v]);
    return out;
}
// a new replay while the app is open (the visitor just finished a map): tell the page
function watchReplays(win) {
    if (!osu) return;
    const timers = new Map();
    for (const [key, sub] of Object.entries(REPLAY_DIRS)) {
        try {
            require('node:fs').watch(path.join(osu.dir, sub), (ev, name) => {
                if (!name || !/\.osr$/i.test(name)) return;
                const k = `${key}/${name}`;
                if (index && index[k]) return;
                clearTimeout(timers.get(k));
                // osu! may still be writing it
                timers.set(k, setTimeout(async () => {
                    timers.delete(k);
                    try {
                        const head = await readReplayHead(path.join(osu.dir, sub, name));
                        if (index) index[k] = head;
                        let origin = null; try { origin = new URL(win.webContents.getURL()).origin; } catch { /* none */ }
                        if (!win.isDestroyed() && origin === SITE) win.webContents.send('osu:newReplay', [k, ...head]);
                    } catch { /* not a whole replay yet, or not one */ }
                }, 1500));
            });
        } catch { /* no such folder */ }
    }
}

// lazer saved something (a new score after a play): read its database again and tell the page about new replays
// (checked every 4 s: a file watch sees nothing either, for the same reason as lazerStamp; reading 24 bytes is nothing)
function watchLazer(win) {
    if (!lazer) return;
    let known = null; // replay keys already seen
    let last = null, seen = null;
    const check = async () => {
        try {
            const keys = (await readLazer()).data.scores.filter((s) => s[0]);
            if (!known) { known = new Set(keys.map((s) => s[0])); return; }
            let origin = null; try { origin = new URL(win.webContents.getURL()).origin; } catch { /* none */ }
            const send = (ch, v) => { if (!win.isDestroyed() && origin === SITE) win.webContents.send(ch, v); };
            send('lazer:changed', lazerCache && lazerCache.stamp); // maps added or removed: the page updates 已下載
            for (const s of keys) {
                if (known.has(s[0])) continue;
                known.add(s[0]);
                send('osu:newReplay', s);
            }
        } catch (err) { console.warn('[lazer]', err.message); }
    };
    check();
    setInterval(async () => {
        const now = await lazerStamp();
        // wait until it has been the same for one round: lazer saves in bursts (an import is many saves)
        if (now && now !== seen && now === last) { seen = now; check(); }
        if (seen === null) seen = now;
        last = now;
    }, 4000);
}

function createWindow() {
    const b = settings.bounds || { width: 1440, height: 900 };
    const win = new BrowserWindow({
        ...b, minWidth: 900, minHeight: 600, title: 'Hanabi', backgroundColor: '#1a1418', autoHideMenuBar: true,
        icon: path.join(__dirname, 'icon.png'),
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false,
            // music may start when the app opens, like osu!'s menu (a website has to wait for a click)
            autoplayPolicy: 'no-user-gesture-required',
        },
    });
    if (settings.maximized) win.maximize();
    const keep = () => { settings.maximized = win.isMaximized(); if (!settings.maximized && !win.isMinimized()) settings.bounds = win.getBounds(); };
    win.on('resize', keep); win.on('move', keep); win.on('close', () => { keep(); saveSettings(); });
    // links to other sites open in the visitor's own browser; "open this map in osu!" (osu://b/<id>,
    // osu://s/<id>, e.g. the event page) goes to Windows, which hands it to the osu! that registered osu://.
    // Only those two: other osu:// links (edit, chat …) stay blocked.
    const OSU_MAP_LINK = /^osu:\/\/[bs]\/\d+\/?$/i;
    win.webContents.setWindowOpenHandler(({ url }) => {
        if (OSU_MAP_LINK.test(url)) { shell.openExternal(url); return { action: 'deny' }; }
        if (isLoginUrl(url)) { startLogin(); return { action: 'deny' }; }
        try { if (INSIDE.has(new URL(url).origin)) { win.loadURL(url); return { action: 'deny' }; } } catch { /* bad url */ }
        if (/^https?:/i.test(url)) shell.openExternal(url);
        return { action: 'deny' };
    });
    win.webContents.on('will-navigate', (e, url) => {
        if (isLoginUrl(url)) { e.preventDefault(); startLogin(); return; }
        try { if (INSIDE.has(new URL(url).origin)) return; } catch { /* bad url */ }
        e.preventDefault(); if (/^https?:/i.test(url) || OSU_MAP_LINK.test(url)) shell.openExternal(url);
    });
    // the page reloaded or left mid-batch: that batch is over
    win.webContents.on('did-start-navigation', (e) => { if (e.isMainFrame && !e.isSameDocument && holding) holdImports(false); });
    showLoader(win);
    return win; // the site is loaded once the osu! folders are found (app.whenReady)
}

/* The loading screen (loading.html, in the app: no network) over the window until the website has loaded
   (owner 2026-12-23: on a first start or a slow connection the window stayed dark for ~8 s and a visitor closed
   it). After 5 s it says the first start takes longer; a failed load says so and tries again every 4 s. */
function showLoader(win) {
    const view = new WebContentsView({ webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
    view.setBackgroundColor('#1a1418');
    win.contentView.addChildView(view);
    const fit = () => { const [w, h] = win.getContentSize(); view.setBounds({ x: 0, y: 0, width: w, height: h }); };
    fit();
    win.on('resize', fit);
    view.webContents.loadFile(path.join(__dirname, 'loading.html'));
    let gone = false, retry = null, failed = false; // failed: this load failed (its error page also "finishes")
    const remove = () => {
        if (gone || win.isDestroyed()) return;
        gone = true; clearTimeout(retry);
        win.removeListener('resize', fit);
        win.contentView.removeChildView(view);
        view.webContents.close();
    };
    const wc = win.webContents;
    wc.on('did-finish-load', () => { if (!gone && !failed && /^https?:/.test(wc.getURL())) setTimeout(() => { if (!failed) remove(); }, 150); });
    wc.on('did-fail-load', (e, code, desc, url, isMainFrame) => {
        if (gone || !isMainFrame || code === -3) return; // -3: aborted (a newer load started)
        failed = true;
        if (!view.webContents.isDestroyed()) view.webContents.executeJavaScript("window.setState && setState('retry')").catch(() => {});
        clearTimeout(retry);
        retry = setTimeout(() => { if (!win.isDestroyed()) { failed = false; win.loadURL(SITE + '/').catch(() => {}); } }, 4000);
    });
}

/* Updates (installed copies only): electron-updater looks at this repo's published GitHub Releases (package.json
   build.publish; a new release is made only when the owner says so). A newer version downloads in the background
   and installs when the app closes; Windows shows its own notice. The installer is not code-signed (owner's
   decision 2026-12-11), so there is no publisher check. */
function checkForUpdate() {
    if (!app.isPackaged) return;
    try {
        const { autoUpdater } = require('electron-updater');
        autoUpdater.autoInstallOnAppQuit = true;
        autoUpdater.on('error', (err) => console.error('[update]', err && err.message));
        autoUpdater.checkForUpdatesAndNotify().catch(() => {});
        setInterval(() => autoUpdater.checkForUpdatesAndNotify().catch(() => {}), 6 * 3600 * 1000);
    } catch (err) { console.error('[update]', err && err.message); }
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
    // the browser opens osu-collection://… (sign-in done): Windows starts the app again with the link, and that copy hands it here
    if (process.defaultApp) app.setAsDefaultProtocolClient(LINK, process.execPath, [path.resolve(process.argv[1])]);
    else app.setAsDefaultProtocolClient(LINK);
    app.on('second-instance', (e, argv) => {
        const link = argv.find((a) => a.startsWith(`${LINK}://`));
        if (link) { finishLogin(link); return; }
        const w = BrowserWindow.getAllWindows()[0]; if (w) { if (w.isMinimized()) w.restore(); w.focus(); }
    });
    app.whenReady().then(async () => {
        await loadSettings();
        const win = createWindow(); // at once, with the loading screen: the folders and the site come after
        osu = await findOsu();
        lazer = await findLazer();
        serveLocal();
        handleDownloads();
        win.loadURL(SITE + '/').catch(() => {}); // a failed load is retried by the loading screen
        watchReplays(win);
        watchLazer(win);
        if ((await inboxFiles()).length) sendToLazer(); // maps still waiting for lazer from last time
        checkForUpdate();
    });
    app.on('window-all-closed', () => app.quit());
}
