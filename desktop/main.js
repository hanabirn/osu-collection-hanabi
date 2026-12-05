'use strict';
/* osu! 歌曲收藏 desktop app (step 1 prototype).

   The window shows the website itself (the live site, or --site=<url> while
   developing), so the site stays the one place features are built. What the
   app adds is a small, read-only bridge to the visitor's own osu! folder
   (preload.js -> window.osuDesktop), which a website can't reach: Chrome
   refuses a site any folder under AppData, where osu!stable lives.

   The bridge only reads, and only inside the osu! folder:
   - osu-local://songs/<set folder>/<file> serves a file from Songs
   - ipc 'osu:*' lists the set folders and a set's files
   Nothing is written to the osu! folder in this step. */
const { app, BrowserWindow, ipcMain, protocol, net, shell, dialog } = require('electron');
const path = require('node:path');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const { pathToFileURL } = require('node:url');

const LIVE = 'https://osu.hanabirn.xyz';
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
    shell.openExternal(`${SITE}/.netlify/functions/osu-login?app=${nonce}`);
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
    const tries = [settings.osuDir, process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'osu!'), 'C:\\osu!', 'D:\\osu!', 'C:\\Program Files\\osu!', 'C:\\Program Files (x86)\\osu!'];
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

// ---------- the bridge ----------
const fromSite = (e) => { try { return new URL(e.senderFrame.url).origin === SITE; } catch { return false; } };
ipcMain.handle('osu:info', (e) => (fromSite(e) ? info() : null));
ipcMain.handle('osu:sets', async (e) => {
    if (!fromSite(e) || !osu) return [];
    const out = [];
    for (const d of await fs.readdir(osu.songs, { withFileTypes: true })) if (d.isDirectory()) out.push(d.name);
    return out;
});
ipcMain.handle('osu:files', async (e, set) => {
    const dir = fromSite(e) && typeof set === 'string' ? inSongs(set) : null; if (!dir) return [];
    try { return (await fs.readdir(dir, { withFileTypes: true })).filter((d) => d.isFile()).map((d) => d.name); } catch { return []; }
});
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

protocol.registerSchemesAsPrivileged([{ scheme: 'osu-local', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);
function serveLocal() {
    protocol.handle('osu-local', async (req) => {
        const u = new URL(req.url);
        const parts = u.pathname.split('/').filter(Boolean).map(decodeURIComponent);
        const file = u.hostname === 'songs' ? inSongs(...parts) : null;
        if (!file) return new Response('not found', { status: 404 });
        const res = await net.fetch(pathToFileURL(file).toString());
        const h = new Headers(res.headers); h.set('Access-Control-Allow-Origin', SITE);
        return new Response(res.body, { status: res.status, headers: h });
    });
}

// ---------- the window ----------
function createWindow() {
    const b = settings.bounds || { width: 1440, height: 900 };
    const win = new BrowserWindow({
        ...b, minWidth: 900, minHeight: 600, title: 'osu! 歌曲收藏', backgroundColor: '#1a1418', autoHideMenuBar: true,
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
    // links to other sites open in the visitor's own browser
    win.webContents.setWindowOpenHandler(({ url }) => {
        if (isLoginUrl(url)) { startLogin(); return { action: 'deny' }; }
        try { if (INSIDE.has(new URL(url).origin)) { win.loadURL(url); return { action: 'deny' }; } } catch { /* bad url */ }
        if (/^https?:/i.test(url)) shell.openExternal(url);
        return { action: 'deny' };
    });
    win.webContents.on('will-navigate', (e, url) => {
        if (isLoginUrl(url)) { e.preventDefault(); startLogin(); return; }
        try { if (INSIDE.has(new URL(url).origin)) return; } catch { /* bad url */ }
        e.preventDefault(); if (/^https?:/i.test(url)) shell.openExternal(url);
    });
    win.loadURL(SITE + '/');
    return win;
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
        osu = await findOsu();
        serveLocal();
        createWindow();
    });
    app.on('window-all-closed', () => app.quit());
}
