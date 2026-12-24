/* The automatic 🎬 recorder (as Bathbot's): runs on GitHub Actions (.github/workflows/render.yml),
   started by the bot (netlify/functions/_render-status.js dispatchRecorder) with a render job's id.

   Opens the site in a headless Chrome, loads the job's replay (js/replay/render-job.js
   replayRenderLoad), records it with the site's own recorder (js/replay/player.js renderVideo,
   720p60, with the presser's own settings when they synced them from the website or set a skin with
   /render-skin (worker/render-settings.js: the skin per mode, 遊戲畫面 or 自訂 and its layout), else the
   default skin and the in-game HUD), turns the sound into AAC with ffmpeg (Chrome on Linux
   can only make Opus; phones want AAC), and uploads it through the same API the visitor's browser
   uses (worker/replay-video.js), which posts it in Discord. Each step is reported back, and the bot
   edits its "Render status" message. A background video browsers can't play (.avi, .flv) is turned
   into mp4 here too (js/replay/player.js asks window.replayVideoConvert, defined below).

   It proves to the site that it is this workflow with GitHub's OIDC token (no password anywhere).
   No packages: Chrome is driven over the DevTools protocol (Node 22's WebSocket).

   Method A (owner 2026-12-12): the workflow runs this on 4 machines at once, PART=0..3 of PARTS=4. Each
   records its piece of the video (js/replay/player.js renderVideo opts.part) into OUT_DIR: piece-<n>.mp4
   (picture only) and piece-<n>.json (the plan and the video's meta), piece 0 also audio.mp4 (the whole
   sound), and the piece holding the preview frame thumb.jpg. A short map needs fewer pieces: the extra
   machines stop at once with nothing. Then one more run with JOIN=<folder of all pieces> joins them with
   ffmpeg (no new encoding of the picture), turns the sound into AAC and uploads the video.
   Without PARTS it records the whole video on one machine, as before.

   env: JOB (the job id), SITE (default https://osu.hanabirn.xyz), CHROME_PATH (default google-chrome),
        FFMPEG_READY (a file that exists once ffmpeg is installed; the workflow installs it meanwhile),
        PARTS, PART, OUT_DIR (a piece) or JOIN (the pieces' folder), FFMPEG (default ffmpeg);
   testing on a computer only: RENDER_API, RENDER_PAGE_PATCH, RENDER_TEST_TOKEN */
import { spawn, execFileSync, execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const JOB = process.env.JOB || '';
const SITE = (process.env.SITE || 'https://osu.hanabirn.xyz').replace(/\/$/, '');
if (!/^[a-f0-9]{32}$/.test(JOB)) { console.error('JOB must be a render job id'); process.exit(2); }
const chrome = process.env.CHROME_PATH || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : 'google-chrome');
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), 'render-'));
// RENDER_API: only for testing on a computer (a stand-in for the site's API)
const API = `${process.env.RENDER_API || `${SITE}/.netlify/functions/replay-render`}?job=${JOB}`;
const PART = 16 * 1024 * 1024;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PARTS = Math.max(1, Number(process.env.PARTS) || 1), PARTNO = Number(process.env.PART) || 0;
let livePieces = PARTS; // how many pieces this map really needs (the page says, renderVideo opts.onPlan)
const OUT_DIR = process.env.OUT_DIR || '';
const FFMPEG = process.env.FFMPEG || 'ffmpeg';
const T0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - T0) / 1000).toFixed(1)}s]`, ...a);

// GitHub's OIDC token for this run (a fresh one each call: they are short-lived)
async function oidc() {
    const u = process.env.ACTIONS_ID_TOKEN_REQUEST_URL, tk = process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
    if (!u || !tk) return process.env.RENDER_TEST_TOKEN || '';
    const r = await fetch(`${u}&audience=hanabi-render`, { headers: { Authorization: `Bearer ${tk}` } });
    return (await r.json()).value;
}
async function api(action, init = {}) {
    const res = await fetch(`${API}${action ? `&${action}` : ''}`, { ...init, headers: { ...(init.headers || {}), Authorization: `Bearer ${await oidc()}` } });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { const e = new Error(data.error || `HTTP ${res.status}`); e.status = res.status; throw e; }
    return data;
}
// waits for the workflow's background ffmpeg install; false when it never came
async function ffmpegReady(maxSecs = 180) {
    const ready = process.env.FFMPEG_READY;
    for (let i = 0; ready && i < maxSecs && !fs.existsSync(ready); i++) await sleep(1000);
    try { execFileSync(FFMPEG, ['-version'], { stdio: 'ignore' }); return true; } catch { return false; }
}
let step = 'score', lastSent = 0, lastPct = -1;
async function progress(s, pct, error, skin) {
    step = s;
    const part = PARTS > 1 && !process.env.JOIN && livePieces > 1 ? { part: PARTNO, parts: livePieces } : {}; // the site averages the pieces
    try { await api('action=progress', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ step: s, pct: pct ?? null, error: error || null, ...part, ...(skin != null ? { skin } : {}) }) }); lastSent = Date.now(); }
    catch (e) { log('progress not sent:', e.message); }
}

// Chrome, with what it says kept in a file (shown when it does not come up)
let PORT = 0, proc = null, tries = 0;
const CHROME_LOG = path.join(WORK, 'chrome.log');
const startChrome = () => {
    PORT = 9400 + Math.floor(Math.random() * 400);
    const logFd = fs.openSync(CHROME_LOG, 'a');
    proc = spawn(chrome, [
    '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${path.join(WORK, `profile${++tries}`)}`,
    '--no-first-run', '--no-default-browser-check', '--autoplay-policy=no-user-gesture-required',
    '--window-size=1920,1080', '--mute-audio', '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    ...(process.platform === 'linux' ? ['--no-sandbox', '--enable-unsafe-swiftshader'] : []),
    'about:blank',
    ], { stdio: ['ignore', logFd, logFd] });
};
if (!process.env.JOIN) startChrome();

let ws, nextId = 1;
const pending = new Map();
const send = (method, params = {}) => new Promise((res, rej) => {
    const id = nextId++;
    pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params }));
});
const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description?.split('\n')[0] || r.exceptionDetails.text);
    return r.result.value;
};
/* The page hands an .avi / .flv background video over in base64 slices (binding __recVideo), ffmpeg turns
   it into an mp4 the browser plays (no sound, at most 1280 wide), and it goes back the same way. */
const PAGE_CONVERT = `window.replayVideoConvert = (u8, name) => new Promise((resolve) => {
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2);
    (window.__vconv = window.__vconv || {})[id] = { resolve, parts: [] };
    setTimeout(() => resolve(null), 300000); // never wait past 5 minutes: the still background then
    const CH = 3 << 20, n = Math.max(1, Math.ceil(u8.length / CH));
    for (let i = 0; i < n; i++) {
        const sub = u8.subarray(i * CH, (i + 1) * CH); let s = '';
        for (let j = 0; j < sub.length; j += 0x8000) s += String.fromCharCode.apply(null, sub.subarray(j, j + 0x8000));
        window.__recVideo(JSON.stringify({ id, name, i, n, b64: btoa(s) }));
    }
});`;
const incoming = new Map();
async function convertVideo(id, name, bytes) {
    const back = async (ok) => {
        if (!ok) return evaluate(`window.__vconv[${JSON.stringify(id)}].resolve(null)`);
        const b64 = fs.readFileSync(ok).toString('base64');
        for (let i = 0; i < b64.length; i += 4_000_000) await evaluate(`window.__vconv[${JSON.stringify(id)}].parts.push(${JSON.stringify(b64.slice(i, i + 4_000_000))})`);
        return evaluate(`(() => { const v = window.__vconv[${JSON.stringify(id)}]; const bin = atob(v.parts.join('')); v.parts = null;
            const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
            v.resolve(new Blob([u], { type: 'video/mp4' })); })()`);
    };
    const t = Date.now();
    try {
        if (!(await ffmpegReady())) { log('no ffmpeg: the background video stays a still picture'); return back(null); }
        const src = path.join(WORK, `bg-in${path.extname(name).replace(/[^.a-z0-9]/gi, '') || '.avi'}`), dst = path.join(WORK, 'bg.mp4');
        fs.writeFileSync(src, bytes);
        await new Promise((res, rej) => execFile(FFMPEG, ['-v', 'error', '-y', '-i', src, '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '28',
            '-vf', "scale='trunc(min(1280,iw)/2)*2':-2", '-pix_fmt', 'yuv420p', '-movflags', '+faststart', dst], { timeout: 240_000 }, (e) => (e ? rej(e) : res())));
        log(`background video ${name} turned into mp4 in ${((Date.now() - t) / 1000).toFixed(1)} s (${(fs.statSync(dst).size / 1e6).toFixed(1)} MB)`);
        return back(dst);
    } catch (e) { log('background video not converted:', e.message.split('\n')[0]); return back(null).catch(() => {}); }
}
function onVideoSlice(payload) {
    const d = JSON.parse(payload);
    const got = incoming.get(d.id) || { parts: [], n: d.n };
    got.parts[d.i] = d.b64;
    incoming.set(d.id, got);
    if (got.parts.filter(Boolean).length === got.n) { incoming.delete(d.id); convertVideo(d.id, d.name, Buffer.from(got.parts.join(''), 'base64')).catch(() => {}); }
}

// a big string out of the page in slices (one CDP message has a size limit)
async function pull(expr) {
    const len = await evaluate(`(${expr}).length`);
    let out = '';
    for (let i = 0; i < len; i += 4_000_000) out += await evaluate(`(${expr}).slice(${i}, ${i + 4_000_000})`);
    return Buffer.from(out, 'base64');
}

// the finished video to the site, which posts it in Discord
async function uploadVideo(file, thumb, meta) {
    await progress('upload');
    const buf = fs.readFileSync(file);
    log(`uploading ${(buf.length / 1e6).toFixed(1)} MB`);
    try {
        await api('action=start', { method: 'POST' });
        const parts = [];
        for (let i = 0, n = Math.ceil(buf.length / PART); i < n; i++) {
            const chunk = buf.subarray(i * PART, Math.min(buf.length, (i + 1) * PART));
            for (let tries = 0; ; tries++) {
                try { parts.push(await api(`action=part&n=${i + 1}`, { method: 'PUT', body: chunk })); break; }
                catch (e) { if (tries >= 2) throw e; await sleep(1500 * (tries + 1)); }
            }
        }
        if (thumb && thumb.length) { try { await api('action=thumb', { method: 'PUT', body: thumb }); } catch { /* the map's cover instead */ } }
        const done = await api('action=complete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ parts, meta }) });
        log('done:', done.video, done.posted ? '(posted in Discord)' : '(not posted)');
    } catch (e) {
        if (e.status === 409) { log('already recorded meanwhile (the visitor’s own browser?)'); process.exit(0); }
        throw e;
    }
}

// JOIN: the pieces (one folder) → one video, uploaded
async function join(dir) {
    const plans = fs.readdirSync(dir).filter((n) => /^piece-\d+\.json$/.test(n)).map((n) => JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')));
    if (!plans.length) { log('no pieces (already recorded?)'); return; }
    plans.sort((a, b) => a.plan.part - b.plan.part);
    const want = plans[0].plan.parts;
    if (plans.length !== want || plans.some((p, i) => p.plan.part !== i || p.plan.parts !== want)) throw new Error(`pieces missing (${plans.length} of ${want})`);
    for (let i = 1; i < plans.length; i++) if (plans[i].plan.from !== plans[i - 1].plan.to) throw new Error('pieces do not meet');
    if (!(await ffmpegReady(300))) throw new Error('no ffmpeg');
    const list = path.join(WORK, 'list.txt');
    fs.writeFileSync(list, plans.map((p) => `file '${path.join(dir, `piece-${p.plan.part}.mp4`).replace(/\\/g, '/')}'`).join('\n'));
    const out = path.join(WORK, 'out.mp4');
    const audio = path.join(dir, 'audio.mp4');
    const t = Date.now();
    execFileSync(FFMPEG, ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, ...(fs.existsSync(audio) ? ['-i', audio, '-map', '0:v', '-map', '1:a', '-c:a', 'aac', '-b:a', '160k'] : []),
        '-c:v', 'copy', '-movflags', '+faststart', out], { stdio: 'inherit' });
    log(`${plans.length} pieces joined in ${((Date.now() - t) / 1000).toFixed(1)} s`);
    const th = path.join(dir, 'thumb.jpg');
    await uploadVideo(out, fs.existsSync(th) ? fs.readFileSync(th) : null, plans[0].meta);
}

if (process.env.JOIN) {
    try { await join(process.env.JOIN); }
    catch (e) { console.error('failed:', e.message); await progress(step, null, e.message); process.exitCode = 1; }
    process.exit();
}

try {
    await progress('replay');
    // up to 40 s (a busy machine: 1 of 4 took over 10 s, 2026-12-12), then once more with a fresh Chrome
    let target;
    for (let attempt = 0; attempt < 2 && !target; attempt++) {
        if (attempt) { log('Chrome did not come up; starting it again'); try { proc.kill('SIGKILL'); } catch { /* gone */ } startChrome(); }
        for (let i = 0; i < 200 && !target; i++) {
            await sleep(200);
            try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((t) => t.type === 'page'); } catch { /* not up yet */ }
        }
    }
    if (!target) {
        try { log('chrome said:', fs.readFileSync(CHROME_LOG, 'utf8').slice(-1500)); } catch { /* nothing */ }
        throw new Error('Chrome did not start');
    }
    log(`Chrome up (try ${tries})`);
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    ws.onmessage = (m) => {
        const d = JSON.parse(m.data);
        if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.rej(new Error(d.error.message)) : p.res(d.result); }
        if (d.method === 'Runtime.bindingCalled' && d.params.name === '__recVideo') onVideoSlice(d.params.payload);
        if (d.method === 'Runtime.exceptionThrown') log('page exception:', (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text).slice(0, 300));
    };
    await send('Runtime.enable');
    await send('Page.enable');
    // English, so the video's few words (the opening card) read the same for everyone
    await send('Page.addScriptToEvaluateOnNewDocument', { source: "try { localStorage.setItem('site_lang', 'en'); } catch (e) {}" });
    await send('Runtime.addBinding', { name: '__recVideo' });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: PAGE_CONVERT });
    // the presser's view and custom layouts, synced from the website: into this browser's storage before the site reads it
    const settings = await api('action=settings').catch((e) => { log('no settings:', e.message); return {}; });
    const hud = settings.prefs && settings.prefs.hud === 'custom' ? 'custom' : 'game';
    if (settings.prefs || settings.layouts) {
        const items = { ...(settings.prefs ? { osu_replay_prefs_v1: JSON.stringify({ ...settings.prefs, muted: false, volume: 1 }) } : {}) };
        for (const [m, v] of Object.entries(settings.layouts || {})) items[`hd-layouts-v1-mode${m}`] = v;
        await send('Page.addScriptToEvaluateOnNewDocument', { source: `try { for (const [k, v] of Object.entries(${JSON.stringify(items)})) localStorage.setItem(k, v); } catch (e) {}` });
        log('settings: view', hud, 'layouts for modes', Object.keys(settings.layouts || {}).join(',') || 'none');
    }
    if (process.env.RENDER_PAGE_PATCH) await send('Page.addScriptToEvaluateOnNewDocument', { source: process.env.RENDER_PAGE_PATCH }); // testing only
    await send('Page.navigate', { url: `${SITE}/?rec=1` });
    // the site's offline cache (js/pwa.js) installs in this fresh browser and then reloads the page once: wait for that
    // (the page is in charge of the cache) before opening the replay, or the reload cuts the loading off
    const ready = 'typeof window.replayRenderLoad === "function" && typeof window.loadReplayFromScore === "function"';
    for (let i = 0; i < 100; i++) { await sleep(300); if (await evaluate(ready).catch(() => false)) break; }
    for (let i = 0; i < 40; i++) { await sleep(250); if (await evaluate('!("serviceWorker" in navigator) || !!navigator.serviceWorker.controller').catch(() => false)) break; }
    for (let i = 0; i < 100; i++) { await sleep(300); if (await evaluate(ready).catch(() => false)) break; }
    await sleep(2000); // the site's own start-up (lazy scripts, language)
    log('site loaded');

    let meta = await evaluate(`(async () => { if (typeof switchTab === 'function') switchTab('replay'); return window.replayRenderLoad(${JSON.stringify(JOB)}); })()`);
    if (!meta) { log('already recorded (the visitor’s own browser?)'); process.exit(0); }
    log('replay loaded:', meta.title, `[${meta.version}]`, meta.player);

    // the presser's skin for this mode, from the website or /render-skin (worker/replay-video.js action=skin)
    const skinName = await evaluate(`(async () => {
        const r = await fetch(${JSON.stringify(`${API}&action=skin&mode=`)} + ${Number(meta.mode) || 0}, { headers: { Authorization: 'Bearer ' + ${JSON.stringify(await oidc())} } });
        if (r.status !== 200) return '';
        const name = decodeURIComponent(r.headers.get('X-Skin-Name') || '') || 'skin';
        // the page's skin warnings, for the check below
        window.__skinWarn = []; const warn = console.warn; console.warn = (...a) => { window.__skinWarn.push(a.map(String).join(' ')); warn.apply(console, a); };
        window.__skinBlob = await r.blob();
        return (await window.replayApplySkinFile(new File([window.__skinBlob], name + '.osk'), false)) || '';
    })()`).catch((e) => { log('skin not used:', e.message); return ''; });
    if (skinName) {
        log('skin:', skinName); meta = await evaluate('window.replayCurrentMeta()');
        // files the skin has that this browser could not decode (drawn with the default instead)
        const bad = await evaluate('(window.replaySkinUndecodable || []).join(", ")').catch(() => '');
        if (bad) log('skin files not decoded (default used):', bad);
        // catch (2026-12-24, a skin's fruits were missing only on this machine): how each fruit image loads here
        if (Number(meta.mode) === 2) {
            const probe = await evaluate(`(async () => {
                const sk = await window.replaySkin.loadSkin(window.__skinBlob, 'probe');
                const c = await sk.forCatch();
                const d = (x) => !x ? 'none' : x.blank ? 'BLANK' : x.bmp ? x.bmp.width + 'x' + x.bmp.height : '?';
                const zip = await window.replayFormats.readZip(await window.__skinBlob.arrayBuffer());
                const raw = [];
                for (const e of zip.entries.filter((e) => /(^|\\/)fruit-(apple|drop)(-overlay)?(@2x)?\\.png$/i.test(e.name))) {
                    let s = e.name + ' m' + e.method + ' ' + e.compSize;
                    try { const b = await zip.read(e); s += ' -> ' + b.length + ' ' + Array.from(b.slice(0, 4)).join(','); const bmp = await createImageBitmap(new Blob([b])); s += ' ok ' + bmp.width + 'x' + bmp.height; }
                    catch (err) { s += ' FAIL ' + (err && err.name) + ': ' + (err && err.message); }
                    raw.push(s);
                }
                return 'fruits ' + c.fruits.map((f) => d(f.base) + '/' + d(f.overlay)).join(' ') + ' | drop ' + d(c.drop.base) + '/' + d(c.drop.overlay)
                    + ' | ' + raw.join(' ; ') + ' | warnings ' + (window.__skinWarn || []).slice(0, 8).join(' ; ');
            })()`).catch((e) => 'probe failed: ' + e.message);
            log('catch skin check:', probe);
        }
    }

    if (PARTNO === 0) await progress('render', 0, null, skinName); // the status message shows the skin used
    const pieceOpts = PARTS > 1 ? `, parts: ${PARTS}, part: ${PARTNO}` : '';
    await evaluate(`(() => { window.__rec = { p: 0 };
        window.replayRenderVideo({ width: 1280, height: 720, bitrate: 6_000_000, hud: ${JSON.stringify(hud)}, hudFps: 15${pieceOpts}, onPlan: (p) => { window.__rec.plan = p; }, onProgress: (q) => { window.__rec.p = q; } })
            .then(async (blob) => {
                if (!blob) { window.__rec.none = true; window.__rec.done = true; return; } // a short map: this piece isn't needed
                const b64 = async (b) => { const u = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
                window.__rec.video = await b64(blob); window.__rec.thumb = blob.thumb ? await b64(blob.thumb) : '';
                window.__rec.audio = blob.audio ? await b64(blob.audio) : ''; window.__rec.plan = blob.plan || null; window.__rec.done = true; })
            .catch((e) => { window.__rec.err = String(e && e.message || e); }); })()`);
    const tRec = Date.now();
    for (;;) {
        await sleep(1000);
        const st = await evaluate('({ p: window.__rec.p, done: !!window.__rec.done, err: window.__rec.err || null, n: window.__rec.plan ? window.__rec.plan.parts : 0 })');
        if (st.n) livePieces = st.n;
        if (st.err) throw new Error(st.err);
        if (st.done) break;
        // the status message: every 10%, at most every 8 s (Discord's edit limits)
        const tenth = Math.floor(st.p * 10);
        if (tenth > lastPct && Date.now() - lastSent > (PARTS > 1 ? 12000 : 8000)) { lastPct = tenth; log(`recording ${Math.round(st.p * 100)}%`); await progress('render', st.p); }
    }
    log(`recorded in ${((Date.now() - tRec) / 1000).toFixed(1)} s`);
    if (PARTS > 1) {
        // a piece: into OUT_DIR for the join (the workflow carries it over)
        if (await evaluate('!!window.__rec.none')) { log(`piece ${PARTNO} not needed (a short map)`); proc.kill(); process.exit(0); }
        const plan = await evaluate('window.__rec.plan');
        fs.mkdirSync(OUT_DIR, { recursive: true });
        fs.writeFileSync(path.join(OUT_DIR, `piece-${PARTNO}.mp4`), await pull('window.__rec.video'));
        const th = await pull('window.__rec.thumb');
        if (th.length) fs.writeFileSync(path.join(OUT_DIR, 'thumb.jpg'), th);
        const au = await pull('window.__rec.audio');
        if (au.length) fs.writeFileSync(path.join(OUT_DIR, 'audio.mp4'), au);
        fs.writeFileSync(path.join(OUT_DIR, `piece-${PARTNO}.json`), JSON.stringify({ plan, meta }));
        log(`piece ${plan.part + 1} of ${plan.parts}: frames ${plan.from}–${plan.to}`);
        proc.kill(); process.exit(0);
    }
    const raw = path.join(WORK, 'raw.mp4'), out = path.join(WORK, 'out.mp4');
    fs.writeFileSync(raw, await pull('window.__rec.video'));
    const thumb = await pull('window.__rec.thumb');
    proc.kill();

    // Opus → AAC (the picture is kept as it is)
    let file = raw;
    if (fs.readFileSync(raw).includes('Opus')) {
        await ffmpegReady();
        try {
            execFileSync(FFMPEG, ['-v', 'error', '-y', '-i', raw, '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', out], { stdio: 'inherit' });
            file = out;
            log('sound turned into AAC');
        } catch (e) { log('ffmpeg failed, keeping the Opus sound:', e.message); }
    }

    await uploadVideo(file, thumb, meta);
} catch (e) {
    console.error('failed:', e.message);
    await progress(step, null, e.message);
    process.exitCode = 1;
} finally {
    try { ws && ws.close(); } catch { /* ignore */ }
    try { proc && proc.kill(); } catch { /* ignore */ }
}
