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
    // a URL the page can fetch (or play) for one file in a set
    fileUrl: (set, file) => `osu-local://songs/${enc(set)}/${enc(file)}`,
    // let the visitor point at their osu! folder when it isn't in a usual place; returns info()
    pick: () => ipcRenderer.invoke('osu:pick'),
});
