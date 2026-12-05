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
    // the files in one set folder
    files: (set) => ipcRenderer.invoke('osu:files', String(set)),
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
    // let the visitor point at their osu! folder when it isn't in a usual place; returns info()
    pick: () => ipcRenderer.invoke('osu:pick'),
});
