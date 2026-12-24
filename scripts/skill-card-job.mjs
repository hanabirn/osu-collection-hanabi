/* The Discord bot's /skill card, drawn on GitHub Actions (.github/workflows/skill-card.yml) when Cloudflare's
   browser can't (owner 2026-12-24, plan C1: its free plan allows 10 browser minutes a day, and the cards
   failed with "Rate limit exceeded" once they were used up). The bot (netlify/functions/discord-interactions.js
   renderSkillCardInto) keeps a card job and starts this with its id.

   Opens the site's card-only page (/?radarcard=…&bare, js/skill-radar.js) in a headless Chrome at 1200×675
   ×2 (as worker/skill-card-png.js), waits for #sr-card[data-ready], and hands the PNG (or the card's error
   message) to worker/skill-card-job.js, which edits the bot's Discord message. 練弱項's maps are read from the
   card (data-bid / data-sid) for the bot's link buttons.

   It proves itself to the site with GitHub's OIDC token (audience hanabi-card): no password anywhere.
   No packages: Chrome over the DevTools protocol (Node 22's WebSocket).
   env: JOB (the card job id), SITE (default https://osu.hanabirn.xyz), CHROME_PATH (default google-chrome);
   testing on a computer only: CARD_TEST_TOKEN */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const JOB = process.env.JOB || '';
const SITE = (process.env.SITE || 'https://osu.hanabirn.xyz').replace(/\/$/, '');
if (!/^[a-f0-9]{32}$/.test(JOB)) { console.error('JOB must be a card job id'); process.exit(2); }
const chrome = process.env.CHROME_PATH || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : 'google-chrome');
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), 'card-'));
const API = `${SITE}/skill-card-job?job=${JOB}`;
const T0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - T0) / 1000).toFixed(1)}s]`, ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function oidc() {
    const u = process.env.ACTIONS_ID_TOKEN_REQUEST_URL, tk = process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
    if (!u || !tk) return process.env.CARD_TEST_TOKEN || '';
    const r = await fetch(`${u}&audience=hanabi-card`, { headers: { Authorization: `Bearer ${tk}` } });
    return (await r.json()).value;
}
async function report(body, headers = {}) {
    const res = await fetch(API, { method: 'POST', body, headers: { ...headers, Authorization: `Bearer ${await oidc()}` } });
    if (!res.ok) throw new Error(`report: HTTP ${res.status} ${(await res.text().catch(() => '')).slice(0, 200)}`);
}

const PORT = 9400 + Math.floor(Math.random() * 400);
const proc = spawn(chrome, [
    '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${path.join(WORK, 'profile')}`,
    '--no-first-run', '--no-default-browser-check', '--window-size=1200,675', '--hide-scrollbars',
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
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text);
    return r.result.value;
};

try {
    // what to draw: the page's address (the bot's player, mode, compare, 練弱項, language)
    const jr = await fetch(API, { headers: { Authorization: `Bearer ${await oidc()}` } });
    const job = await jr.json().catch(() => ({}));
    if (!jr.ok || !job.page) throw new Error(`job: HTTP ${jr.status} ${job.error || ''}`);
    let target;
    for (let i = 0; i < 150 && !target; i++) {
        await sleep(200);
        try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((t) => t.type === 'page'); } catch { /* not up yet */ }
    }
    if (!target) throw new Error('Chrome did not start');
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    ws.onmessage = (m) => {
        const d = JSON.parse(m.data);
        if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.rej(new Error(d.error.message)) : p.res(d.result); }
    };
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 675, deviceScaleFactor: 2, mobile: false });
    log('drawing', job.page.replace(/radarcard=[^&]*/, 'radarcard=…'));
    await send('Page.navigate', { url: `${SITE}${job.page}` });
    /* ready: #sr-card[data-ready] for 1.5 s in a row (the site's offline cache may reload the page once in a
       fresh browser, which draws the card again); a big mania profile can take a few minutes */
    let state = null, since = 0;
    for (const end = Date.now() + 4 * 60e3; Date.now() < end;) {
        await sleep(500);
        const s = await evaluate(`(() => { const c = document.getElementById('sr-card'); return c && c.dataset.ready ? c.dataset.ready : ''; })()`).catch(() => '');
        if (s && s === state) { if (Date.now() - since > 1500) break; } else { state = s; since = Date.now(); }
    }
    if (!state) throw new Error('timeout');
    if (state === 'error') {
        const msg = await evaluate(`(document.querySelector('#sr-card .sr-card-wait') || {}).textContent || ''`);
        log('the card says:', msg);
        await report(JSON.stringify({ error: msg || 'failed' }), { 'Content-Type': 'application/json' });
    } else {
        await sleep(400); // the covers on the card
        const maps = await evaluate(`[...document.querySelectorAll('#sr-card [data-bid][data-sid]')].map((e) => e.dataset.bid + ':' + e.dataset.sid).join(',')`);
        const shot = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: 1200, height: 675, scale: 1 } });
        const png = Buffer.from(shot.data, 'base64');
        log('card', png.length, 'bytes', maps ? `maps ${maps}` : '');
        await report(png, { 'Content-Type': 'image/png', 'X-Skill-Maps': maps || '' });
    }
    log('done');
} catch (e) {
    log('failed:', e.message);
    await report(JSON.stringify({ error: e.message === 'timeout' ? 'timeout' : 'failed' }), { 'Content-Type': 'application/json' }).catch((x) => log(x.message));
    process.exitCode = 1;
} finally {
    try { ws && ws.close(); } catch { /* gone */ }
    try { proc.kill('SIGKILL'); } catch { /* gone */ }
}
