'use strict';
/* window.osuDesktop: what the website can ask the app for. Read-only, inside the osu! folder only
   (main.js checks every call comes from the site and every path stays inside Songs). */
const { contextBridge, ipcRenderer } = require('electron');

const enc = (s) => encodeURIComponent(s);
contextBridge.exposeInMainWorld('osuDesktop', {
    // { found, dir, songs, version }
    info: () => ipcRenderer.invoke('osu:info'),
    // the set folders in Songs ("123456 Artist - Title")
    sets: () => ipcRenderer.invoke('osu:sets'),
    // the files in one set folder (deep = also those in its sub folders, as "sub/file")
    files: (set, deep) => ipcRenderer.invoke('osu:files', String(set), !!deep),
    // .osz files in Songs that osu! hasn't imported yet
    osz: () => ipcRenderer.invoke('osu:osz'),
    // a URL the page can fetch (or play) for one file in a set
    fileUrl: (set, file) => `osu-local://songs/${enc(set)}/${enc(file)}`,
    // osu!'s beatmap list (osu!.db) as a URL the page can fetch
    dbUrl: () => 'osu-local://osu/osu!.db',
    // changes when osu!.db or the Songs folder changes
    stamp: () => ipcRenderer.invoke('osu:stamp'),
    // during a batch download, wait and hand all the new maps to osu! at the end (on = true at the start, false at the end)
    holdImports: (on) => ipcRenderer.invoke('osu:hold', !!on),
    // osu!'s collections: collection.db as a URL to fetch; whether osu! is running (it must be closed to write)
    collectionUrl: () => 'osu-local://osu/collection.db',
    running: () => ipcRenderer.invoke('osu:running'),
    // osu!'s local scores (scores.db) as a URL to fetch
    scoresUrl: () => 'osu-local://osu/scores.db',
    // write a new collection.db (Uint8Array); the old one is backed up first. Returns { ok, backup?, error? }
    writeCollection: (bytes) => ipcRenderer.invoke('osu:writeCollection', bytes),
    // { list: backup names newest first, lastWrite: ms }
    backups: () => ipcRenderer.invoke('osu:backups'),
    restoreCollection: (name) => ipcRenderer.invoke('osu:restoreCollection', String(name)),
    // skins in osu!'s Skins folder, a skin's files ("sub/file" for sub folders), and a URL for one file
    skins: () => ipcRenderer.invoke('osu:skins'),
    skinFiles: (name) => ipcRenderer.invoke('osu:skinFiles', String(name)),
    skinUrl: (name, file) => `osu-local://skins/${enc(name)}/${String(file).split('/').map(enc).join('/')}`,
    // every replay in Data\r and Replays: [key, mode, mapMd5, player, n300, n100, n50, geki, katu, miss, score, combo, perfect, mods, ms]
    replays: () => ipcRenderer.invoke('osu:replays'),
    replayUrl: (key) => { const [dir, ...name] = String(key).split('/'); return `osu-local://replays/${enc(dir)}/${enc(name.join('/'))}`; },
    // called with one such row when a new replay appears (the visitor just finished a map)
    onNewReplay: (cb) => { ipcRenderer.on('osu:newReplay', (ev, row) => cb(row)); },
    // let the visitor point at their osu! folder when it isn't in a usual place; returns info()
    pick: () => ipcRenderer.invoke('osu:pick'),
});
