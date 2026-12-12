/* ===== 同步到 Discord 自動錄影 =====
   The bot's automatic 🎬 recorder (scripts/render-job.mjs) runs in a fresh browser, so it can't see
   what this visitor keeps here. This sends it a copy, kept with their osu! account
   (worker/render-settings.js): each mode's skin (the file, once even when several modes use it),
   the view (遊戲畫面 / 自訂) and the custom layouts per mode. The bot finds it through /link.
   A panel row in the replay's ⚙ menu (js/replay/player.js mounts it). */
(function () {
    const L = (zh) => (window.replayText ? window.replayText(zh) : zh);
    const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
    const API = '/.netlify/functions/render-settings';
    const MODES = ['osu!', 'Taiko', 'Catch', 'Mania'];
    const MAX = 100 * 1024 * 1024;
    const token = () => (typeof getOsuAuthToken === 'function' ? getOsuAuthToken() : null);

    async function call(method, query, body, headers = {}) {
        const res = await fetch(`${API}${query || ''}`, { method, body, headers: { ...headers, Authorization: `Bearer ${token()}` } });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) { const e = new Error(data.error || `HTTP ${res.status}`); e.status = res.status; throw e; }
        return data;
    }
    async function sha256(blob) {
        const h = new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()));
        return Array.from(h, (b) => b.toString(16).padStart(2, '0')).join('');
    }
    const summary = (set) => MODES.map((name, m) => {
        const v = set && set.modes && set.modes[m];
        return `${name}：${v && v.sha ? esc(v.name) : esc(L('預設'))}`;
    }).join(' · ');
    const when = (at) => { try { return new Date(at).toLocaleString(undefined, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };

    async function sync(say) {
        // this browser's skins, one file per distinct skin
        const modes = {}, files = new Map();
        for (let m = 0; m < 4; m++) {
            const raw = window.replaySkin && window.replaySkin.savedSkinRaw ? await window.replaySkin.savedSkinRaw(m) : null;
            if (!raw) { modes[m] = null; continue; }
            if (raw.blob.size > MAX) throw new Error(`${MODES[m]}：${L('皮膚超過 100 MB，沒辦法同步')}`);
            const sha = await sha256(raw.blob);
            files.set(sha, raw.blob);
            modes[m] = { sha, name: raw.name, size: raw.blob.size };
        }
        let prefs = null;
        try { prefs = JSON.parse(localStorage.getItem('osu_replay_prefs_v1')); } catch { /* defaults */ }
        const layouts = {};
        for (let m = 0; m < 4; m++) { try { const v = localStorage.getItem(`hd-layouts-v1-mode${m}`); if (v) layouts[m] = v; } catch { /* none */ } }

        const { have } = await call('GET');
        const todo = [...files.keys()].filter((sha) => !have.includes(sha));
        for (let i = 0; i < todo.length; i++) {
            say(`${L('上傳皮膚')} ${i + 1}/${todo.length}…`);
            await call('PUT', `?sha=${todo[i]}`, files.get(todo[i]), { 'Content-Type': 'application/zip' });
        }
        say(L('儲存設定…'));
        return (await call('POST', '', JSON.stringify({ modes, prefs, layouts }), { 'Content-Type': 'application/json' })).set;
    }

    function mount(el) {
        if (!el) return;
        el.innerHTML = `<span class="rp-skin-btns"><button type="button" class="rp-btn" data-sync>🎬 ${esc(L('同步到 Discord 自動錄影'))}</button></span>
            <small class="rp-opt-hint" data-note></small>`;
        const btn = el.querySelector('[data-sync]'), note = el.querySelector('[data-note]');
        const say = (html) => { note.innerHTML = html; };
        const hint = esc(L('把四個模式的皮膚和畫面（遊戲畫面／自訂）交給 bot。遊戲畫面：按 🎬 就自動錄。自訂：bot 會給你一個連結，在自己的瀏覽器錄（比較順）。Discord 要用 /link 綁定同一個 osu! 帳號。'));
        if (!token()) {
            btn.disabled = true;
            say(`${esc(L('先用 osu! 登入網站才能同步。'))} ${hint}`);
            return;
        }
        say(hint);
        call('GET').then(({ set }) => { if (set) say(`${esc(L('上次同步'))} ${esc(when(set.at))}：${summary(set)}`); }).catch(() => { /* the hint stays */ });
        btn.addEventListener('click', async () => {
            btn.disabled = true;
            try {
                const set = await sync((t) => say(esc(t)));
                say(`✅ ${esc(L('已同步'))}：${summary(set)}`);
            } catch (e) {
                say(`❌ ${esc(e.status === 401 ? L('登入過期了，請重新用 osu! 登入') : e.status === 413 ? L('皮膚超過 100 MB，沒辦法同步') : e.message || L('同步失敗，稍後再試'))}`);
            } finally { btn.disabled = false; }
        });
    }

    window.replayRenderSync = { mount };
})();
