/* Test: record a replay video in a headless Chrome, the way the Discord bot could do it on its own
   (GitHub Actions) instead of in the requester's browser. Uses the site's own recorder
   (js/replay/player.js renderVideo), so the video looks exactly like the replay player.

   node scripts/render-test.mjs <site url> <replay .osr path or URL> <out.mp4> [seconds] [chrome path]

   No packages: talks to Chrome over the DevTools protocol (Node 22's WebSocket). */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const [site, osrPath, outPath, secsArg, chromeArg] = process.argv.slice(2);
if (!site || !osrPath || !outPath) { console.error('usage: render-test.mjs <site> <osr> <out.mp4> [seconds] [chrome]'); process.exit(2); }
const secs = Number(secsArg) || 60;
const chrome = chromeArg || process.env.CHROME_PATH
    || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : 'google-chrome');
const PORT = 9400 + Math.floor(Math.random() * 400);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'render-test-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const T0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - T0) / 1000).toFixed(1)}s]`, ...a);

const proc = spawn(chrome, [
    '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--autoplay-policy=no-user-gesture-required',
    '--window-size=1920,1080', '--mute-audio', '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    ...(process.platform === 'linux' ? ['--no-sandbox', '--enable-unsafe-swiftshader'] : []),
    'about:blank',
], { stdio: 'ignore' });

let ws, nextId = 1;
const pending = new Map();
const send = (method, params = {}) => new Promise((res, rej) => {
    const id = nextId++;
    pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params }));
});
const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
};

try {
    let target;
    for (let i = 0; i < 50 && !target; i++) {
        await sleep(200);
        try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((t) => t.type === 'page'); } catch { /* not up yet */ }
    }
    if (!target) throw new Error('Chrome did not start');
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    ws.onmessage = (m) => {
        const d = JSON.parse(m.data);
        if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.rej(new Error(d.error.message)) : p.res(d.result); }
        if (d.method === 'Runtime.exceptionThrown') log('page exception:', (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text).slice(0, 300));
        if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') log('page error:', d.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 300));
    };
    await send('Runtime.enable');
    await send('Page.enable');
    log('chrome', (await send('Browser.getVersion')).product);
    await send('Page.navigate', { url: site });
    for (let i = 0; i < 100; i++) { await sleep(300); if (await evaluate('typeof window.loadReplayFile === "function"')) break; }
    await sleep(3000); // the site's own start-up (lazy scripts, language) before opening a replay
    log('site loaded');

    // the replay: a file, or a URL (the site's own replay-fetch, so no one's replay sits in the repo)
    const osr = /^https?:/.test(osrPath) ? Buffer.from(await (await fetch(osrPath)).arrayBuffer()) : fs.readFileSync(osrPath);
    const b64 = osr.toString('base64');
    await evaluate(`(() => { const b = Uint8Array.from(atob(${JSON.stringify(b64)}), (c) => c.charCodeAt(0));
        window.loadReplayFile(new File([b], 'test.osr')); })()`);
    for (let i = 0; ; i++) {
        await sleep(500);
        if (await evaluate('typeof window.replayRenderVideo === "function"')) break;
        if (i === 40 && process.env.RT_SHOT) fs.writeFileSync(process.env.RT_SHOT, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
        if (i > 360) throw new Error('replay did not open in 3 minutes');
    }
    log('replay loaded (beatmap and audio downloaded)');

    await evaluate(`(() => { window.__rt = { p: 0 };
        window.replayRenderVideo({ previewSecs: ${secs}, onProgress: (q) => { window.__rt.p = q; } })
            .then(async (blob) => { const buf = new Uint8Array(await blob.arrayBuffer()); window.__rt.size = buf.length;
                let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
                window.__rt.b64 = btoa(s); window.__rt.done = true; })
            .catch((e) => { window.__rt.err = String(e && e.message || e); }); })()`);
    const tRec = Date.now();
    let lastShown = -1;
    for (;;) {
        await sleep(1000);
        const st = await evaluate('({ p: window.__rt.p, done: !!window.__rt.done, err: window.__rt.err || null })');
        if (st.err) throw new Error('render failed: ' + st.err);
        const pct = Math.floor(st.p * 10);
        if (pct !== lastShown) { lastShown = pct; log(`recording ${Math.round(st.p * 100)}%`); }
        if (st.done) break;
    }
    const recSecs = (Date.now() - tRec) / 1000;
    const len = await evaluate('window.__rt.b64.length');
    let b = '';
    for (let i = 0; i < len; i += 4_000_000) b += await evaluate(`window.__rt.b64.slice(${i}, ${i + 4_000_000})`);
    fs.writeFileSync(outPath, Buffer.from(b, 'base64'));
    log(`done: ${secs} s of video recorded in ${recSecs.toFixed(1)} s (${(secs / recSecs).toFixed(2)}x real time), ${(fs.statSync(outPath).size / 1e6).toFixed(1)} MB -> ${outPath}`);
} catch (e) {
    console.error(e.message);
    process.exitCode = 1;
} finally {
    try { ws && ws.close(); } catch { /* ignore */ }
    proc.kill();
    await sleep(500);
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* chrome may still hold it */ }
}
