/* ===== 重播: the replay page (nav 重播, #page-replay) =====
   Three ways in, as mania-tracker's replay page has them:
   - 找玩家: a country's top players, or any player by name; their best
     scores with the ones osu! keeps a replay for, ▶ to watch, ⚔ to compare
     with someone on the same map;
   - 雙人比較: two scores (links or .osr files) side by side;
   - 上傳檔案: an .osr from the visitor's computer;
   - 我的 osu! 重播 (desktop app only): every replay in the visitor's own osu! folder (Data\r, Replays), newest first,
     with a mode filter and a search; a toast offers the newest one as soon as osu! saves it.
   最近觀看 on the right keeps the last replays watched in this browser (the
   files themselves in IndexedDB, so any of them opens again offline).
   Lists come from netlify/functions/replay-hub.js. */
(function () {
    const L = (zh) => (window.replayText ? window.replayText(zh) : zh);
    const esc = (s) => (typeof escHtml === 'function' ? escHtml(String(s)) : String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`));
    const ENDPOINT = () => window.REPLAY_HUB_ENDPOINT || '/.netlify/functions/replay-hub';
    const MODES = [['osu', 'osu!'], ['taiko', 'taiko'], ['fruits', 'catch'], ['mania', 'mania']];
    const MODE_NUM = { osu: 0, taiko: 1, fruits: 2, mania: 3 };
    const PER_PAGE = 12;

    const state = { pane: 'player', mode: 'mania', country: '', scoreType: 'best', page: 0, players: null, user: null, scores: null, onlyReplays: true, busy: '', error: '' };
    try { const m = localStorage.getItem('replay-hub-mode'); if (MODE_NUM[m] != null) state.mode = m; } catch { /* default */ }
    try { const c = localStorage.getItem('replay-hub-country'); if (/^[A-Z]{2}$/.test(c || '')) state.country = c; } catch { /* worldwide */ }
    // countries in the menu: where most osu! players are, named in the visitor's language
    const COUNTRIES = 'US KR JP CN TW HK MO SG MY ID PH TH VN IN AU NZ CA MX BR AR CL PE CO VE UY GB IE FR DE NL BE LU CH AT IT ES PT PL CZ SK HU RO BG GR HR SI RS UA BY RU KZ LT LV EE FI SE NO DK IS TR IL SA AE EG ZA'.split(' ');
    const countryName = (cc) => {
        try {
            const lang = typeof siteLang !== 'undefined' ? ({ zh: 'zh-Hant', 'zh-Hans': 'zh-Hans' }[siteLang] || siteLang) : 'zh-Hant';
            return new Intl.DisplayNames([lang], { type: 'region' }).of(cc) || cc;
        } catch { return cc; }
    };

    /* ----- 最近觀看: list in localStorage, files in IndexedDB ----- */
    const RECENT_KEY = 'replay-recent-v1';
    const RECENT_MAX = 12;
    const readRecent = () => { try { return JSON.parse(localStorage.getItem(RECENT_KEY)) || []; } catch { return []; } };
    const writeRecent = (list) => { try { localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, RECENT_MAX))); } catch { /* per-device nicety */ } };
    let dbP = null;
    const db = () => dbP || (dbP = new Promise((res, rej) => {
        const r = indexedDB.open('osu-replay-recent', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('files');
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
    }));
    const idb = async (mode, fn) => { const d = await db(); return new Promise((res, rej) => { const tx = d.transaction('files', mode); const q = fn(tx.objectStore('files')); tx.oncomplete = () => res(q && q.result); tx.onerror = () => rej(tx.error); }); };

    // called by the player once a replay is loaded (js/replay/player.js)
    async function remember(file, replay, bm, acc) {
        const key = replay.replayMd5 || `${replay.beatmapMd5}:${replay.player}:${replay.score}`;
        const item = {
            key, mode: replay.mode, player: replay.player, acc, mods: replay.mods, score: replay.score,
            title: bm.title, artist: bm.artist, version: bm.version, setId: bm.beatmapset_id, at: Date.now(),
        };
        const list = [item, ...readRecent().filter((x) => x.key !== key)];
        writeRecent(list);
        try {
            const buf = await file.arrayBuffer();
            await idb('readwrite', (s) => { s.put(buf, key); for (const old of list.slice(RECENT_MAX)) s.delete(old.key); });
        } catch { /* the list still shows it; reopening asks for the file */ }
        renderRecent();
    }
    async function openRecent(key) {
        const item = readRecent().find((x) => x.key === key);
        let buf = null;
        try { buf = await idb('readonly', (s) => s.get(key)); } catch { buf = null; }
        if (!buf) { setError(L('這個重播的檔案已經不在這個瀏覽器裡了，請重新上傳')); return; }
        window.loadReplayFile(new File([buf], `${(item && item.title) || 'replay'}.osr`));
    }
    function clearRecent() {
        writeRecent([]);
        idb('readwrite', (s) => s.clear()).catch(() => {});
        renderRecent();
    }

    /* ----- 我的 osu! 重播 (the desktop app: window.osuDesktop.replays) ----- */
    const D = window.osuDesktop && window.osuDesktop.replays ? window.osuDesktop : null;
    const MINE_PER_PAGE = 20;
    const mine = { rows: null, db: null, mode: -1, q: '', page: 0, busy: false, error: '' };
    // a row from the app: [key, mode, mapMd5, player, n300, n100, n50, geki, katu, miss, score, combo, perfect, mods, ms]
    // (osu!lazer's add r[15] = { lazer: 1, acc, rank, mods: [acronyms], … }: lazer's own accuracy and grade)
    const mineAcc = (r) => {
        if (r[15] && r[15].acc >= 0) return r[15].acc;
        const [, mode, , , a, b, c, g, k, m] = r;
        if (mode === 1) { const t = a + b + m; return t ? (a + b / 2) / t : 1; }
        if (mode === 2) { const t = a + b + c + k + m; return t ? (a + b + c) / t : 1; }
        if (mode === 3) { const t = a + b + c + g + k + m; return t ? (300 * (a + g) + 200 * k + 100 * b + 50 * c) / (300 * t) : 1; }
        const t = a + b + c + m; return t ? (300 * a + 100 * b + 50 * c) / (300 * t) : 1;
    };
    // the grade as osu!stable gives it (HD / FL make SS and S silver)
    const mineRank = (r) => {
        if (r[15] && r[15].rank) return r[15].rank;
        const [, mode, , , a, b, c, , , m, , , , mods] = r;
        const acc = mineAcc(r);
        let g;
        if (mode === 2 || mode === 3) {
            const s = mode === 2 ? [0.98, 0.94, 0.9, 0.85] : [0.95, 0.9, 0.8, 0.7];
            g = acc >= 1 ? 'X' : acc > s[0] ? 'S' : acc > s[1] ? 'A' : acc > s[2] ? 'B' : acc > s[3] ? 'C' : 'D';
        } else {
            const t = a + b + c + m || 1, r3 = a / t, r5 = c / t;
            g = acc >= 1 ? 'X' : r3 > 0.9 && r5 < 0.01 && !m ? 'S' : (r3 > 0.8 && !m) || r3 > 0.9 ? 'A' : (r3 > 0.7 && !m) || r3 > 0.8 ? 'B' : r3 > 0.6 ? 'C' : 'D';
        }
        if ((g === 'X' || g === 'S') && (mods & (8 | 1024))) g += 'H';
        return g;
    };
    const mineMap = (r) => (mine.db && mine.db.byMd5.get(r[2])) || null;
    const mineWhen = (ms) => {
        const d = new Date(ms);
        const lang = typeof siteLang !== 'undefined' ? ({ zh: 'zh-Hant', 'zh-Hans': 'zh-Hans' }[siteLang] || siteLang) : 'zh-Hant';
        const o = { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' };
        if (d.getFullYear() !== new Date().getFullYear()) o.year = 'numeric';
        try { return new Intl.DateTimeFormat(lang, o).format(d); } catch { return d.toLocaleString(); }
    };
    async function loadMine(force) {
        if (!D || mine.busy || (mine.rows && !force)) return;
        mine.busy = true; mine.error = '';
        if (state.pane === 'mine') render();
        try {
            const [rows, db] = await Promise.all([D.replays(), typeof window.osuLocalDb === 'function' ? window.osuLocalDb().catch(() => null) : null]);
            mine.rows = rows.sort((x, y) => y[14] - x[14]);
            mine.db = db;
        } catch (err) { console.error('[replay hub] my replays', err); mine.error = L('讀不到 osu! 的重播'); }
        mine.busy = false;
        if (state.pane === 'mine') render();
    }
    async function playMine(key) {
        try {
            const res = await fetch(D.replayUrl(key));
            if (!res.ok) throw new Error(String(res.status));
            window.loadReplayFile(new File([await res.arrayBuffer()], key.split('/').pop()));
        } catch { mine.error = L('讀不到 osu! 的重播'); render(); }
    }
    function mineFiltered() {
        const q = mine.q.trim().toLowerCase();
        return (mine.rows || []).filter((r) => {
            if (mine.mode >= 0 && r[1] !== mine.mode) return false;
            if (!q) return true;
            const m = mineMap(r);
            return `${m ? `${m.artist} ${m.title} ${m.version} ${m.creator}` : ''} ${r[3]}`.toLowerCase().includes(q);
        });
    }
    function mineRowHtml(r) {
        const m = mineMap(r);
        const rank = mineRank(r);
        const modeLab = (MODES.find(([k]) => MODE_NUM[k] === r[1]) || [])[1] || '';
        return `
            <li class="rh-mrow" style="${m && m.setId > 0 ? `--cover:url('https://assets.ppy.sh/beatmaps/${esc(m.setId)}/covers/slimcover@2x.jpg')` : ''}">
                <span class="rh-mwhen">${esc(mineWhen(r[14]))}</span>
                <span class="rh-mmode">${esc(modeLab)}</span>
                <span class="rh-map"><b>${esc(m ? m.title : L('不在 osu! 裡的譜面'))}</b><small><span class="rh-ver">${m ? `[${esc(m.version)}] · ${esc(m.artist)}` : ''}${r[3] ? ` · ${esc(r[3])}` : ''}${r[15] && r[15].lazer ? ' · <i class="rh-lz">lazer</i>' : ''}</span></small></span>
                <span class="rh-mods">${modBadges(r[15] && r[15].mods ? r[15].mods.filter((x) => x !== 'CL') : modsFromBits(r[13]))}</span>
                <span class="rh-acc">${(mineAcc(r) * 100).toFixed(2)}%</span>
                <span class="rh-rank is-${esc(rank.toLowerCase())}">${esc(rank.replace('XH', 'SS').replace('X', 'SS').replace('SH', 'S'))}</span>
                <button type="button" class="rh-play" data-mine="${esc(r[0])}" title="${esc(L('播放'))}" aria-label="${esc(L('播放'))}">▶︎</button>
            </li>`;
    }
    function mineHtml() {
        const counts = [0, 0, 0, 0];
        for (const r of mine.rows || []) counts[r[1]]++;
        const all = (mine.rows || []).length;
        const list = mineFiltered();
        const pages = Math.max(1, Math.ceil(list.length / MINE_PER_PAGE));
        mine.page = Math.min(mine.page, pages - 1);
        const chips = [[-1, L('全部'), all], ...MODES.map(([k, lab]) => [MODE_NUM[k], lab, counts[MODE_NUM[k]]])];
        const bar = `
            <div class="rh-mbar">
                <div class="rh-seg" role="tablist">${chips.map(([v, lab, c]) => `<button type="button" role="tab" aria-selected="${mine.mode === v}" data-mine-mode="${v}">${esc(lab)} <small>${n(c)}</small></button>`).join('')}</div>
                <input type="search" class="rh-mq" data-mine-q value="${esc(mine.q)}" placeholder="🔍 ${esc(L('搜尋譜面或玩家'))}" aria-label="${esc(L('搜尋譜面或玩家'))}" autocomplete="off">
            </div>`;
        if (mine.busy && !mine.rows) return bar + `<ol class="rh-mlist">${Array.from({ length: 10 }, () => '<li class="rh-mrow is-skel"></li>').join('')}</ol>`;
        if (mine.error) return bar + `<p class="rh-empty rh-pad">${esc(mine.error)}</p>`;
        if (!list.length) return bar + `<p class="rh-empty rh-pad">${esc(all ? L('沒有符合的重播') : L('osu! 裡還沒有重播'))}</p>`;
        const shown = list.slice(mine.page * MINE_PER_PAGE, (mine.page + 1) * MINE_PER_PAGE);
        return bar + `<ol class="rh-mlist">${shown.map(mineRowHtml).join('')}</ol>
            <div class="rh-pager rh-mpager">
                <button type="button" data-mine-page="-1" ${mine.page ? '' : 'disabled'} aria-label="‹">‹</button>
                <span>${n(mine.page + 1)} / ${n(pages)} · ${esc(L('共 {0} 個重播').replace('{0}', n(list.length)))}</span>
                <button type="button" data-mine-page="1" ${mine.page < pages - 1 ? '' : 'disabled'} aria-label="›">›</button>
            </div>`;
    }
    // osu! just saved a replay (the visitor finished a map): add it to the list and offer it
    if (D && D.onNewReplay) {
        D.onNewReplay(async (row) => {
            if (!Array.isArray(row) || row.length < 15) return;
            if (mine.rows) { mine.rows = [row, ...mine.rows.filter((r) => r[0] !== row[0])]; if (state.pane === 'mine') render(); }
            if (typeof window.osuLocalDb === 'function') mine.db = await window.osuLocalDb().catch(() => mine.db);
            const m = mineMap(row);
            document.querySelector('.rh-toast')?.remove();
            const t = document.createElement('div');
            t.className = 'rh-toast';
            t.setAttribute('role', 'status');
            t.innerHTML = `
                <span class="rh-toast-txt"><small>${esc(L('剛打完的重播'))}</small><b>${esc(m ? `${m.title} [${m.version}]` : L('不在 osu! 裡的譜面'))}</b><small>${(mineAcc(row) * 100).toFixed(2)}% · ${esc(mineRank(row).replace('XH', 'SS').replace('X', 'SS').replace('SH', 'S'))}</small></span>
                <button type="button" class="rh-play" data-toast-play>▶︎</button>
                <button type="button" class="rh-toast-x" aria-label="${esc(L('關閉'))}">×</button>`;
            document.body.appendChild(t);
            const close = () => t.remove();
            t.querySelector('[data-toast-play]').addEventListener('click', () => { close(); playMine(row[0]); });
            t.querySelector('.rh-toast-x').addEventListener('click', close);
            setTimeout(close, 30000);
        });
    }

    /* ----- data ----- */
    async function getJson(params) {
        const base = ENDPOINT();
        // a local preview can point at static files: …/rank-mania.json, …/user-mania-name.json
        const url = base.endsWith('/')
            ? `${base}${params.rankings ? `rank-${params.mode}` : `user-${params.mode}-${String(params.user).toLowerCase()}`}.json`
            : `${base}?${new URLSearchParams(params)}`;
        const res = await fetch(url);
        if (res.status === 404) throw new Error(L('找不到這個玩家'));
        if (!res.ok) throw new Error(L('osu! 暫時連不上，稍後再試'));
        return res.json();
    }
    /* 找玩家 is three columns on one screen: the ranking (left), the chosen
       player's scores (middle), 最近觀看 (right). The list's #1 opens by itself,
       and follows the mode and country while the visitor hasn't searched for
       someone (state.fromList); a searched player stays across modes.
       Each load drops answers that arrive after a newer one was asked for. */
    let playersReq = 0, userReq = 0;
    async function loadPlayers() {
        const req = ++playersReq;
        state.players = null; state.busy = 'players'; state.listError = ''; render();
        try {
            const players = (await getJson(state.country ? { rankings: 1, mode: state.mode, country: state.country } : { rankings: 1, mode: state.mode })).players || [];
            if (req !== playersReq) return;
            state.players = players;
        } catch (e) { if (req !== playersReq) return; state.listError = e.message; }
        state.busy = ''; render();
        if (state.players && state.players.length && (state.fromList || !state.user)) loadUser(state.players[0].id, true);
    }
    async function loadUser(name, fromList) {
        const req = ++userReq;
        state.fromList = !!fromList;
        const known = (state.players || []).find((p) => String(p.id) === String(name));
        state.user = known ? { ...known } : { name }; state.scores = null; state.userBusy = true; state.error = ''; render();
        try {
            const d = await getJson(state.scoreType === 'recent' ? { user: name, mode: state.mode, type: 'recent' } : { user: name, mode: state.mode });
            if (req !== userReq) return;
            state.user = d.user; state.scores = d.scores || [];
        } catch (e) { if (req !== userReq) return; state.error = e.message; state.user = null; }
        state.userBusy = false; render();
    }
    const setError = (msg) => { state.error = msg; render(); };

    // what the search box holds: a score (link, or a long id) or a player (name, link, short id)
    function readQuery(text) {
        const s = String(text || '').trim();
        if (!s) return null;
        if (/scores\//.test(s) || /^\d{9,}$/.test(s)) return { score: s };
        const u = s.match(/users\/(\d+)/) || s.match(/users\/([^/?#]+)/);
        return { user: u ? decodeURIComponent(u[1]) : s };
    }
    function submitSearch(text) {
        const q = readQuery(text);
        if (!q) return;
        if (q.score) window.loadReplayFromScore(q.score);
        else loadUser(q.user);
    }

    /* ----- 雙人比較: two scores, each a link or a file ----- */
    const cmp = { a: null, b: null }; // { file } or { text }
    async function asFile(side) {
        const v = cmp[side];
        if (v && v.file) return v.file;
        const text = document.getElementById(`rh-cmp-${side}`)?.value || '';
        if (!text.trim()) throw new Error(L('請兩邊都放一份成績'));
        return window.replayScoreFile(text);
    }
    async function startCompare() {
        const msg = document.getElementById('rh-cmp-msg');
        const say = (m) => { if (msg) { msg.textContent = m; msg.hidden = !m; } };
        try {
            say(L('讀取中…'));
            const [fa, fb] = await Promise.all([asFile('a'), asFile('b')]);
            say('');
            await window.loadReplayFile(fa);
            if (window.replayCompareWith) await window.replayCompareWith(fb);
        } catch (e) { say(e && e.message ? e.message : String(e)); }
    }

    /* ----- rendering ----- */
    const n = (v) => Number(v || 0).toLocaleString();
    const flag = (cc) => (cc ? `<img class="rh-flag" src="https://flagcdn.com/24x18/${esc(String(cc).toLowerCase())}.png" alt="${esc(cc)}" title="${esc(cc)}" loading="lazy">` : '');
    const modBadges = (mods) => (mods || []).filter((m) => m !== 'NM').map((m) => (typeof scModBadge === 'function' ? scModBadge(m) : `<b class="rh-mod">${esc(m)}</b>`)).join('');
    const modsFromBits = (bits) => (typeof decodeOsuMods === 'function' ? decodeOsuMods(bits).filter((m) => m !== 'NM' && !(m === 'DT' && decodeOsuMods(bits).includes('NC'))) : []);
    const ago = (t) => {
        const s = Math.max(0, (Date.now() - t) / 1000);
        if (s < 3600) return L('{0} 分鐘前').replace('{0}', Math.max(1, Math.round(s / 60)));
        if (s < 86400) return L('{0} 小時前').replace('{0}', Math.round(s / 3600));
        return L('{0} 天前').replace('{0}', Math.round(s / 86400));
    };

    function modeChips() {
        return `<div class="rh-modes" role="radiogroup" aria-label="${esc(L('模式'))}">${MODES.map(([k, lab]) =>
            `<button type="button" role="radio" aria-checked="${state.mode === k}" data-mode="${k}">${lab}</button>`).join('')}</div>`;
    }

    // the ranking, one line per player, in its own scrolling box
    function playersHtml() {
        const head = `
            <div class="rh-rank-head">
                <span>${state.country ? `${flag(state.country)} ${esc(L('頂尖玩家'))}` : `<span aria-hidden="true">🌐</span> ${esc(L('全球頂尖玩家'))}`}</span>
                <select class="rh-country" data-country aria-label="${esc(L('國家／地區'))}">
                    <option value="">🌐 ${esc(L('全球'))}</option>
                    ${COUNTRIES.map((cc) => [cc, countryName(cc)]).sort((a, b) => a[1].localeCompare(b[1])).map(([cc, name]) => `<option value="${cc}"${state.country === cc ? ' selected' : ''}>${esc(name)}</option>`).join('')}
                </select>
            </div>`;
        if (state.busy === 'players') return head + `<ol class="rh-ranks">${Array.from({ length: 12 }, () => '<li class="rh-rk is-skel"></li>').join('')}</ol>`;
        const list = state.players || [];
        if (!list.length) return head + `<p class="rh-empty rh-pad">${esc(state.listError || L('沒有資料'))}</p>`;
        const on = state.user && state.user.id != null ? String(state.user.id) : '';
        return head + `<ol class="rh-ranks">${list.map((p, i) => `
            <li><button type="button" class="rh-rk${String(p.id) === on ? ' is-on' : ''}" data-user="${esc(p.id)}" data-from-list aria-current="${String(p.id) === on}">
                <span class="rh-rk-no">#${n(i + 1)}</span>
                <img class="rh-av" src="${esc(p.avatar || `https://a.ppy.sh/${p.id}`)}" alt="" loading="lazy">
                <span class="rh-rk-name">${flag(p.country)} <b>${esc(p.name)}</b></span>
                <span class="rh-rk-pp">${n(Math.round(p.pp || 0))}</span>
            </button></li>`).join('')}</ol>`;
    }

    // the chosen player: their profile cover as a banner, then their scores, each row on its map's cover
    function userHtml() {
        const u = state.user;
        if (!u) return `<div class="rh-ban"></div><p class="rh-empty rh-pad">${esc(state.error || L('沒有資料'))}</p>`;
        const all = state.scores || [];
        const withReplay = all.filter((s) => s.replay).length;
        const ban = `
            <div class="rh-ban" style="${u.cover ? `--cover:url('${esc(u.cover)}')` : ''}">
                ${u.avatar || u.id ? `<img class="rh-ban-av" src="${esc(u.avatar || `https://a.ppy.sh/${u.id}`)}" alt="">` : ''}
                <div class="rh-ban-txt">
                    <b class="rh-ban-name">${esc(u.name || '')} ${flag(u.country)}</b>
                    <small>${[u.rank ? `#${n(u.rank)}` : '', u.pp ? `${n(Math.round(u.pp))}pp` : '', state.scores ? L('有重播 {0} / {1}').replace('{0}', withReplay).replace('{1}', all.length) : ''].filter(Boolean).map(esc).join(' · ')}</small>
                </div>
            </div>
            <div class="rh-bar">
                <div class="rh-seg" role="tablist">${[['best', L('最佳成績')], ['recent', L('最近成績')]].map(([k, lab]) => `<button type="button" role="tab" aria-selected="${state.scoreType === k}" data-type="${k}">${esc(lab)}</button>`).join('')}</div>
                <label class="rh-only"><input type="checkbox" data-only ${state.onlyReplays ? 'checked' : ''}> ${esc(L('只顯示有重播的'))}</label>
            </div>`;
        if (state.userBusy) return ban + `<ol class="rh-scores">${Array.from({ length: 9 }, () => '<li class="rh-row is-skel"></li>').join('')}</ol>`;
        const list = state.onlyReplays ? all.filter((s) => s.replay) : all;
        if (!list.length) return ban + `<p class="rh-empty rh-pad">${esc(state.scoreType === 'recent' ? (all.length ? L('最近的成績都沒有線上重播') : L('最近 24 小時沒有通過的成績')) : (all.length ? L('這位玩家的最佳成績都沒有線上重播') : L('這個模式還沒有最佳成績')))}</p>`;
        return ban + `<ol class="rh-scores">${list.map((s) => `
            <li class="rh-row${s.replay ? '' : ' is-off'}" style="--cover:url('https://assets.ppy.sh/beatmaps/${esc(s.set && s.set.id)}/covers/slimcover@2x.jpg')">
                <span class="rh-rank is-${esc(String(s.rank || '').toLowerCase())}">${esc(String(s.rank || '').replace('XH', 'SS').replace('X', 'SS').replace('SH', 'S'))}</span>
                <span class="rh-map"><b>${esc(s.set ? s.set.title : '')}</b><small><span class="rh-ver">${esc(s.beatmap ? s.beatmap.version : '')}${s.beatmap ? ` · ${Number(s.beatmap.stars || 0).toFixed(2)}★` : ''}</span></small></span>
                <span class="rh-mods">${modBadges(s.mods)}</span>
                <span class="rh-acc">${(Number(s.acc || 0) * 100).toFixed(2)}%</span>
                <span class="rh-pp">${n(Math.round(s.pp || 0))}pp</span>
                ${s.replay ? `<span class="rh-acts">
                    <button type="button" class="rh-play" data-play="${esc(s.id)}" title="${esc(L('播放'))}" aria-label="${esc(L('播放'))}">▶︎</button>
                    <button type="button" class="rh-act" data-vs="${esc(s.id)}" title="${esc(L('雙人比較'))}" aria-label="${esc(L('雙人比較'))}">⚔</button>
                </span>` : `<span class="rh-acts rh-noreplay">${esc(L('沒有重播'))}</span>`}
            </li>`).join('')}</ol>`;
    }

    function paneHtml() {
        if (state.pane === 'player') {
            return `
                <section class="rh-col rh-col-rank">
                    <div class="rh-col-top">
                        <form class="rh-search" data-search>
                            <input type="search" id="rh-q" placeholder="🔍" aria-label="${esc(L('搜尋玩家，或貼上成績網址'))}" aria-describedby="rh-q-hint" autocomplete="off">
                            <button type="submit" class="rh-go">${esc(L('搜尋'))}</button>
                        </form>
                        <small class="rh-q-hint" id="rh-q-hint">${esc(L('搜尋玩家，或貼上成績網址'))}</small>
                        ${modeChips()}
                    </div>
                    ${playersHtml()}
                </section>
                <section class="rh-col rh-col-user">${userHtml()}</section>`;
        }
        if (state.pane === 'mine') return mineHtml();
        if (state.pane === 'compare') {
            const side = (k, label) => `
                <div class="rh-cmp-side is-${k}">
                    <h3>${esc(label)}</h3>
                    <input type="text" id="rh-cmp-${k}" placeholder="${esc(L('貼上 osu! 成績網址或成績 ID'))}" autocomplete="off">
                    <label class="rh-drop rh-drop-sm" data-cmp-file="${k}">
                        <input type="file" accept=".osr" hidden>
                        <span>${cmp[k] && cmp[k].file ? `✔ ${esc(cmp[k].file.name)}` : esc(L('或選擇 .osr 檔案'))}</span>
                    </label>
                </div>`;
            return `
                <p class="rh-hint">${esc(L('兩份成績要是同一張譜面、同樣的倍速'))}</p>
                <div class="rh-cmp">${side('a', L('左邊玩家'))}<div class="rh-vs">VS</div>${side('b', L('右邊玩家'))}</div>
                <p class="rh-err" id="rh-cmp-msg" hidden></p>
                <button type="button" class="rh-go rh-go-big" data-cmp-start>⚔ ${esc(L('開始比較'))}</button>`;
        }
        return `
            <label class="rh-drop" data-upload>
                <input type="file" accept=".osr" hidden>
                <span class="rh-drop-ic" aria-hidden="true">▶</span>
                <b>${esc(L('把 .osr 重播檔拖到這裡，或點一下選擇檔案'))}</b>
                <small>${esc(L('支援 osu! 全部四個模式。譜面和音樂會自動從 osu.direct 下載。'))}</small>
            </label>
            <form class="rh-search" data-score>
                <input type="text" placeholder="${esc(L('貼上 osu! 成績網址或成績 ID'))}" aria-label="${esc(L('貼上 osu! 成績網址或成績 ID'))}" autocomplete="off">
                <button type="submit" class="rh-go">${esc(L('載入'))}</button>
            </form>`;
    }

    function recentHtml() {
        const list = readRecent();
        return `
            <div class="rh-side-head"><h3>${esc(L('最近觀看'))}</h3>${list.length ? `<button type="button" class="rh-link" data-clear>${esc(L('清除'))}</button>` : ''}</div>
            ${list.length ? `<ol class="rh-recent">${list.map((r) => `
                <li><button type="button" class="rh-rcard" data-recent="${esc(r.key)}" style="--cover:url('https://assets.ppy.sh/beatmaps/${esc(r.setId)}/covers/card@2x.jpg')">
                    <span class="rh-rmain"><b>${esc(r.title)}</b><small>[${esc(r.version)}] · ${esc(r.player)}</small></span>
                    <span class="rh-rside"><b>${(Number(r.acc || 0) * 100).toFixed(2)}%</b><small>${esc(MODES.find(([k]) => MODE_NUM[k] === r.mode)?.[1] || '')} · ${esc(ago(r.at))}</small></span>
                </button></li>`).join('')}</ol>` : `<p class="rh-empty">${esc(L('看過的重播會出現在這裡'))}</p>`}`;
    }

    let root = null;
    function render() {
        root = document.getElementById('replay-hub');
        if (!root) return;
        const tabs = [['player', L('找玩家')], ['compare', L('雙人比較')], ['upload', L('上傳檔案')], ...(D ? [['mine', L('我的 osu! 重播')]] : [])];
        const q = root.querySelector('#rh-q');
        const keepQ = q ? q.value : '';
        root.innerHTML = `
            <div class="rh-head">
                <h2 class="rh-title"><span aria-hidden="true">▶</span> ${esc(L('重播播放器'))}</h2>
                <div class="rh-tabs" role="tablist">${tabs.map(([k, lab]) => `<button type="button" role="tab" aria-selected="${state.pane === k}" data-pane="${k}">${esc(lab)}</button>`).join('')}</div>
            </div>
            <div class="rh-body${state.pane === 'player' ? ' is-cols' : ''}">
                <div class="rh-main">${paneHtml()}</div>
                <aside class="rh-side" id="rh-recent">${recentHtml()}</aside>
            </div>`;
        const q2 = root.querySelector('#rh-q');
        if (q2 && keepQ) q2.value = keepQ;
    }
    function renderRecent() { const el = document.getElementById('rh-recent'); if (el) el.innerHTML = recentHtml(); }

    function wire() {
        root = document.getElementById('replay-hub');
        if (!root || root.dataset.wired) return;
        root.dataset.wired = '1';
        root.addEventListener('click', (e) => {
            const t = e.target;
            const pick = (sel) => t.closest(sel);
            let b;
            if ((b = pick('[data-pane]'))) { state.pane = b.dataset.pane; state.error = ''; render(); if (state.pane === 'mine') loadMine(true); return; }
            if ((b = pick('[data-mine]'))) { playMine(b.dataset.mine); return; }
            if ((b = pick('[data-mine-mode]'))) { mine.mode = Number(b.dataset.mineMode); mine.page = 0; render(); return; }
            if ((b = pick('[data-mine-page]'))) { mine.page += Number(b.dataset.minePage); render(); root.querySelector('.rh-mlist')?.scrollTo(0, 0); return; }
            if ((b = pick('[data-mode]'))) {
                state.mode = b.dataset.mode; state.page = 0;
                try { localStorage.setItem('replay-hub-mode', state.mode); } catch { /* fine */ }
                // the list follows the mode; a searched player stays (their scores in this mode),
                // else the new list's #1 opens (loadPlayers)
                if (state.user && state.user.id && !state.fromList) loadUser(state.user.id);
                loadPlayers();
                return;
            }
            if ((b = pick('[data-type]'))) { if (state.scoreType !== b.dataset.type) { state.scoreType = b.dataset.type; if (state.user && state.user.id) loadUser(state.user.id); } return; }
            if ((b = pick('[data-page]'))) { state.page += Number(b.dataset.page); render(); return; }
            if ((b = pick('[data-user]'))) { loadUser(b.dataset.user, 'fromList' in b.dataset); return; }
            if (pick('[data-back]')) { state.user = null; state.scores = null; state.error = ''; render(); if (!state.players) loadPlayers(); return; }
            if ((b = pick('[data-play]'))) { window.loadReplayFromScore(`https://osu.ppy.sh/scores/${b.dataset.play}`); return; }
            if ((b = pick('[data-vs]'))) { window.loadReplayFromScore(`https://osu.ppy.sh/scores/${b.dataset.vs}`).then(() => { if (window.replayOpenComparePick) window.replayOpenComparePick(); }); return; }
            if ((b = pick('[data-recent]'))) { openRecent(b.dataset.recent); return; }
            if (pick('[data-clear]')) { clearRecent(); return; }
            if (pick('[data-cmp-start]')) { startCompare(); }
        });
        // searching 我的 osu! 重播 as you type (only the list is redrawn, so the box keeps the focus)
        root.addEventListener('input', (e) => {
            if (!e.target.matches('[data-mine-q]')) return;
            mine.q = e.target.value; mine.page = 0;
            const bar = root.querySelector('.rh-mbar');
            const html = mineHtml();
            const tmp = document.createElement('div'); tmp.innerHTML = html;
            tmp.querySelector('.rh-mbar')?.remove();
            while (bar && bar.nextSibling) bar.nextSibling.remove();
            if (bar) bar.after(...tmp.childNodes);
        });
        root.addEventListener('change', (e) => {
            const t = e.target;
            if (t.matches('[data-only]')) { state.onlyReplays = t.checked; render(); return; }
            if (t.matches('[data-country]')) {
                state.country = t.value; state.page = 0;
                try { localStorage.setItem('replay-hub-country', state.country); } catch { /* fine */ }
                loadPlayers(); return;
            }
            if (t.matches('input[type=file]')) {
                const f = t.files && t.files[0];
                if (!f) return;
                const side = t.closest('[data-cmp-file]');
                if (side) { cmp[side.dataset.cmpFile] = { file: f }; render(); return; }
                if (t.closest('[data-upload]')) window.loadReplayFile(f);
            }
        });
        root.addEventListener('submit', (e) => {
            e.preventDefault();
            const f = e.target;
            const val = f.querySelector('input').value;
            if (f.matches('[data-search]')) submitSearch(val);
            else if (f.matches('[data-score]')) window.loadReplayFromScore(val);
        });
        // dropping an .osr on the upload box (the page-wide drop in player.js also works)
        root.addEventListener('dragover', (e) => { if (e.target.closest('.rh-drop')) { e.preventDefault(); e.target.closest('.rh-drop').classList.add('is-over'); } });
        root.addEventListener('dragleave', (e) => { const d = e.target.closest('.rh-drop'); if (d) d.classList.remove('is-over'); });
        root.addEventListener('drop', (e) => {
            const d = e.target.closest('.rh-drop');
            const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
            if (!d || !f) return;
            e.preventDefault(); e.stopPropagation();
            d.classList.remove('is-over');
            if (d.dataset.cmpFile) { cmp[d.dataset.cmpFile] = { file: f }; render(); }
            else window.loadReplayFile(f);
        });
    }

    window.ensureReplayHub = function ensureReplayHub() {
        render();
        wire();
        if (!state.players && !state.user && state.busy !== 'players') loadPlayers();
    };
    window.refreshReplayHub = function refreshReplayHub() { if (document.getElementById('replay-hub')?.childElementCount) render(); };
    window.replayHub = { remember };
})();
