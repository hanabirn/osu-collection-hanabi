/* ===== Server event page (上方「活動」→ 伺服器活動；2026-12-17 前在 社群 下) =====
   The page the owner chose on 2026-12-10 (layout A, "儀表板"), on real data:
     /.netlify/functions/event-results   pool of opened rounds + standings (public)
     /.netlify/functions/event-register  sign up (POST) / roster (GET)
     /.netlify/functions/event-submit    hand in a replay (POST) / my record (GET ?me)
   The 活動分數 shown right after an upload is worked out here, in the
   browser, with the site's replay engine (loaded on first use) and
   js/event/event-score.js; the official one comes from the hourly job
   (scripts/event-score.mjs), which runs the same code.
   Languages (owner 2026-12-12: all 9 site languages, added in steps): L(繁中, English) in the code; every
   other language comes from js/event/i18n/<lang>.js, made by scripts/event-i18n.mjs (zh-Hans from the
   Traditional text by OpenCC, the rest from scripts/event-i18n/<lang>.json, keyed by the Traditional
   sentence). A sentence with no translation shows in English. */
(function () {
    const API = '/.netlify/functions/';
    const MODES = [
        { key: 'standard', label: 'osu!', icon: 'assets/icons/mode-standard.svg' },
        { key: 'taiko', label: 'Taiko', icon: 'assets/icons/mode-taiko.svg' },
        { key: 'catch', label: 'Catch', icon: 'assets/icons/mode-catch.svg' },
        { key: 'mania', label: 'Mania', icon: 'assets/icons/mode-mania.svg' },
    ];
    const ROUND_ZH = ['熱身輪', '32 強', '16 強', '8 強', '4 強', '決賽', '總決賽'];
    const ROUND_CODE = ['Warmup', 'RO32', 'RO16', 'QF', 'SF', 'F', 'GF'];
    const ROUND_FULL = ['Warmup', 'Round of 32', 'Round of 16', 'Quarterfinals', 'Semifinals', 'Finals', 'Grand Finals'];
    const GROUPS = { standard: ['1–4', '5–7'], mania: ['1–4', '5–7'], taiko: ['1–3', '4–7'], catch: ['1–3', '4–7'] };
    const SV2 = 536870912;
    const LOCAL_KEY = 'hanabi-event-s1-scores'; // replay md5 -> the score this browser worked out

    const LANG = () => (typeof siteLang === 'string' && siteLang) || 'zh';
    const EV_LANGS = ['zh-Hans', 'ja', 'ko', 'fr', 'ru', 'es', 'de', 'pl']; // the languages with a js/event/i18n/<lang>.js
    const DICTS = (window.EVENT_I18N = window.EVENT_I18N || {});
    const dict = () => DICTS[LANG()] || null;
    const zh = () => LANG() === 'zh'; // Traditional, the text written in the code
    const cjk = () => /^(zh|ja|ko)/.test(LANG());
    const LOCALE = () => ({ zh: 'zh-TW', 'zh-Hans': 'zh-CN', ja: 'ja-JP', ko: 'ko-KR', en: 'en-GB' }[LANG()] || LANG());
    // a translation of the Traditional sentence a; keys with {0} {1} … stand for the parts filled in at run time
    const PATS = new Map();
    function tr(D, a) {
        if (Object.prototype.hasOwnProperty.call(D.s, a)) return D.s[a];
        let pats = PATS.get(D);
        if (!pats) {
            pats = Object.keys(D.s).filter((k) => /\{\d+\}/.test(k)).map((k) => {
                const names = [];
                const body = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\{(\d+)\\\}/g, (_, n) => { names.push(+n); return '([\\s\\S]*?)'; });
                return { re: new RegExp('^' + body + '$'), names, out: D.s[k], lit: k.replace(/\{\d+\}/g, '').length };
            }).sort((x, y) => y.lit - x.lit);
            PATS.set(D, pats);
        }
        for (const q of pats) {
            const m = q.re.exec(a);
            if (m) { const v = {}; q.names.forEach((n, i) => { v[n] = m[i + 1]; }); return q.out.replace(/\{(\d+)\}/g, (_, n) => v[n] ?? ''); }
        }
        return null;
    }
    const L = (a, b) => {
        if (zh()) return a;
        const D = dict();
        // L('', ' left'): the Traditional text is empty, so is the translation (English puts the word after)
        const t = D ? (a === '' ? '' : tr(D, a)) : null;
        return t != null ? t : b;
    };
    // a language's file is loaded on first use; the page draws again when it is in
    const dictLoading = {};
    function needDict() {
        const lang = LANG();
        if (!EV_LANGS.includes(lang) || DICTS[lang] || dictLoading[lang]) return;
        dictLoading[lang] = true;
        const sc = document.createElement('script');
        sc.src = `js/event/i18n/${lang}.js`;
        sc.onload = () => (S.sim ? load() : render()); // the simulation's data has words in it
        sc.onerror = () => { dictLoading[lang] = false; };
        document.head.appendChild(sc);
    }
    // the round's own name in this language (null: use the English code or full name)
    const localRound = (i) => (zh() ? ROUND_ZH[i] : (dict() && dict().rounds && dict().rounds[i]) || null);
    const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const fmt = (n) => Math.round(n).toLocaleString('en-US');
    const roundName = (i) => (localRound(i) ? `${localRound(i)} <em class="ev-rc">${ROUND_CODE[i]}</em>` : ROUND_FULL[i]);
    const groupName = (mode, g) => L(`${GROUPS[mode][g === 'B' ? 1 : 0]} 位數`, `${GROUPS[mode][g === 'B' ? 1 : 0]} digit`);
    const flag = (cc) => (cc ? `<img class="ev-flag" src="https://flagcdn.com/${esc(String(cc).toLowerCase())}.svg" alt="">` : '');
    const me = () => (typeof getLoggedInOsuUser === 'function' ? getLoggedInOsuUser() : null);
    const authed = () => { const u = me(); return u && u.id && u.token ? u : null; };
    const starColor = (s) => {
        const stops = [[0.1, '#4290fb'], [1.25, '#4fc0ff'], [2, '#4fffd5'], [2.5, '#7cff4f'], [3.3, '#f6f05c'], [4.2, '#ff8068'], [4.9, '#ff4e6f'], [5.8, '#c645b8'], [6.7, '#6563de'], [7.7, '#18158e'], [9, '#000000']];
        for (let i = stops.length - 1; i >= 0; i--) if (s >= stops[i][0]) return stops[i][1];
        return stops[0][1];
    };
    const day = (t) => new Date(t).toLocaleDateString(LOCALE(), { month: cjk() ? 'numeric' : 'short', day: 'numeric', weekday: 'short', timeZone: 'UTC' });
    // the server sends each message in Chinese (error) and English (error_en)
    const errText = (data, status) => (zh() ? data.error : LANG() === 'zh-Hans' && dict() && data.error ? [...data.error].map((c) => dict().chars[c] || c).join('') : data.error_en || data.error) || `HTTP ${status}`;
    // already downloaded: in the app, what is in the visitor's osu! (Songs, osu!.db, lazer); in a browser,
    // maps downloaded from this site or in an osu!.db they picked (js/local-db-match.js)
    const have = (setId) => typeof isLocalDbMatched === 'function' && isLocalDbMatched(Number(setId));
    const localScores = () => { try { return JSON.parse(localStorage.getItem(LOCAL_KEY)) || {}; } catch { return {}; } };

    // rules first (owner 2026-12-10): visitors learn how it works and sign up before the pool
    const S = { test: false, mode: null, group: null, view: 'info', infoSub: 'rules', data: null, mine: null, ranks: null, ranksFor: null, loading: false, timer: null, whoAll: true }; // whoAll: 報名名單 opens on 全部
    // where the visitor was (test round, tab, mode, group) survives a reload in this browser tab, e.g. a new site
    // version: the owner in the test round was sent back to the real event and thought the sign-ups were gone
    let drawnLang = null; // the language the data was loaded in (the simulation's made-up data has words)
    const PLACE = 'hanabi-event-place';
    try {
        const p = JSON.parse(sessionStorage.getItem(PLACE)) || {};
        if (['info', 'score', 'who', 'prize', 'pool', 'review', 'feedback'].includes(p.view)) S.view = p.view;
        if (p.mode) S.mode = p.mode;
        if (p.group) S.group = p.group;
        S.wantTest = !!p.test; // applied once we know the visitor is the owner
    } catch { /* fresh */ }
    // the bot's /submit test: links here with ?practice: open the practice round's pool
    if (/[?&]practice\b/.test(location.search)) { S.wantTest = true; S.view = 'pool'; }
    // the bot's /submit DM: ?fx=<replay md5> opens that replay's formula (owner 2026-12-12)
    const fxQ = location.search.match(/[?&]fx=([0-9a-f]{32})/);
    if (fxQ) { S.wantFx = fxQ[1]; S.view = 'pool'; }
    const keepPlace = () => { try { sessionStorage.setItem(PLACE, JSON.stringify({ test: S.test, view: S.view, mode: S.mode, group: S.group })); } catch { /* ignore */ } };
    const root = () => document.getElementById('event-root');
    // 🎬 模擬比賽過程 (owner 2026-12-12, js/event/event-sim.js): S.sim = { t } is a made-up clock and made-up data
    const nowT = () => (S.sim ? S.sim.t : Date.now());

    /* ---------- time ---------- */
    const roundStart = (r) => S.data.start + (r - 1) * S.data.roundDays * 86400000;
    const roundEnd = (r) => roundStart(r + 1) - 1;
    const signupEnd = () => roundEnd(1); // the last moment of sign-up: the end of round 1
    function left(t) {
        const s = Math.max(0, Math.floor((t - nowT()) / 1000));
        const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = String(s % 60).padStart(2, '0');
        return L(`${d} 天 ${h} 小時 ${m} 分 ${sec} 秒`, `${d}d ${h}h ${m}m ${sec}s`);
    }

    /* ---------- data ---------- */
    // the test round (the 練習回合 for everyone until the real event starts, owner 2026-12-12; the owner's own after):
    // every event call gets ?test, and the token when signed in (the server checks both)
    const TN = () => (S.practice !== false ? L('練習回合', 'Practice round') : L('測試回合', 'Test round'));
    const withTest = (path) => (S.test ? `${path}${path.includes('?') ? '&' : '?'}test` : path);
    async function getJSON(path, opts = {}) {
        if (S.sim && window.eventSim) return window.eventSim.answer(path, opts, S.sim.t, zh());
        const u = authed();
        // the owner sees every round's pool ahead (owner 2026-12-21); the server checks the token again
        const peek = !S.test && u && path.startsWith('event-results?') && isOwner();
        if (peek) path += '&preview';
        if ((S.test || peek) && u) opts = { ...opts, headers: { Authorization: `Bearer ${u.token}`, ...(opts.headers || {}) } };
        const res = await fetch(API + withTest(path), opts);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw Object.assign(new Error(errText(data, res.status)), { status: res.status });
        return data;
    }
    async function loadMine() {
        const u = authed();
        S.mine = null;
        if (S.sim) { try { S.mine = (await getJSON('event-submit?me')).me; } catch { S.mine = null; } return; }
        if (!u) return;
        try { S.mine = (await getJSON('event-submit?me', { headers: { Authorization: `Bearer ${u.token}` } })).me; } catch { S.mine = null; }
    }
    let fxSub = null;
    async function load() {
        drawnLang = LANG();
        S.loading = true;
        S.prizes = null;
        try {
            if (!S.mine) await loadMine();
            fxSub = S.wantFx && S.mine && (S.mine.subs || []).find((x) => x.replayMd5 === S.wantFx);
            if (fxSub) { S.mode = fxSub.mode; S.group = (S.mine.modes[fxSub.mode] && S.mine.modes[fxSub.mode].group) || S.group; }
            if (!S.mode) {
                const signed = S.mine && Object.keys(S.mine.modes || {});
                S.mode = (signed && signed[0]) || 'standard';
            }
            if (!S.group) S.group = (S.mine && S.mine.modes && S.mine.modes[S.mode] && S.mine.modes[S.mode].group) || 'A';
            S.data = await getJSON(`event-results?mode=${S.mode}&group=${S.group}`);
            if (typeof S.data.practice === 'boolean') S.practice = S.data.practice;
            // a group merged into the other shows the one it plays in
            if (S.data.mergedInto && S.data.mergedInto[S.group] !== S.group) {
                S.group = S.data.mergedInto[S.group];
                S.data = await getJSON(`event-results?mode=${S.mode}&group=${S.group}`);
            }
        } catch (err) {
            S.data = null;
            S.error = err.message;
            // the practice round closed since this page last showed it: back to the real event
            if (S.test && err.status === 403 && !isOwner()) { S.test = false; S.practice = false; S.mine = null; S.loading = false; return load(); }
        }
        S.loading = false;
        render();
        if (fxSub && S.data) {
            const md5 = S.wantFx; S.wantFx = null; const pid = fxSub.beatmapId; fxSub = null;
            try { history.replaceState(null, '', location.pathname + location.hash); } catch { /* ignore */ }
            showFormula(md5, pid, true);
        }
    }

    /* ---------- 🎬 模擬比賽過程 (owner only) ---------- */
    const SIM_STEP = 6 * 3600000; // ▶ moves the clock 6 hours a step
    function simPhases() {
        const E = window.eventSim;
        const list = [{ t: E.START - 2 * 86400000, zh: '報名中', en: 'Sign-up' }];
        for (let r = 1; r <= E.ROUNDS; r++) {
            list.push({ t: E.roundStart(r) + 36 * 3600000, zh: ROUND_ZH[r - 1], en: ROUND_CODE[r - 1], round: r - 1 });
            list.push({ t: E.roundEnd(r) + 10 * 60000, zh: '算分中', en: 'Scoring', sub: true });
        }
        list.push({ t: E.END + 86400000, zh: '賽季結束', en: 'Over' });
        return list;
    }
    // the owner; on a local preview anyone (made-up data, nothing reaches the server)
    const simAllowed = () => isOwner() || /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
    function simBar() {
        if (!S.sim) return `<div class="ev-simbar"><button data-sim>${L('🎬 模擬比賽過程（只有站長看得到）', '🎬 Simulate the season (owner only)')}</button></div>`;
        const E = window.eventSim;
        if (!E) return `<div class="ev-simbar on"><span>${L('載入模擬中…', 'Loading the simulation…')}</span></div>`;
        const t = S.sim.t;
        const when = new Date(t).toLocaleString(LOCALE(), { month: 'numeric', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });
        const ph = simPhases();
        let cur = 0; ph.forEach((p, i) => { if (t >= p.t - 1) cur = i; });
        return `<div class="ev-simbar on">
            <div class="ev-sim-row"><button data-sim>${L('← 結束模擬', '← End the simulation')}</button>
              <b class="ev-sim-now">🎬 ${L('模擬時間', 'Simulated time')} <span>${esc(when)} (UTC)</span></b>
              <button data-simplay class="ev-sim-play">${S.sim.playing ? L('⏸ 暫停', '⏸ Pause') : L('▶ 自動播放', '▶ Play')}</button>
              <button data-simstep="-1">${L('◀ 6 小時', '◀ 6 h')}</button><button data-simstep="1">${L('6 小時 ▶', '6 h ▶')}</button>
              <span class="ev-sim-note">${L('時間、圖池、玩家和成績都是假的，只在這個分頁；不會影響正式活動，也不會交出任何東西。', 'Time, pool, players and scores are all made up, in this tab only: the real event is untouched and nothing is handed in.')}</span></div>
            <input type="range" class="ev-sim-range" data-simrange min="${E.START - 3 * 86400000}" max="${E.END + 2 * 86400000}" step="3600000" value="${t}">
            <div class="ev-sim-phases">${ph.map((p, i) => `<button data-simt="${p.t}" class="${i === cur ? 'on' : ''}${p.sub ? ' sub' : ''}">${esc(p.round != null ? localRound(p.round) || p.en : L(p.zh, p.en))}</button>`).join('')}</div>
          </div>`;
    }
    function simNote(text) {
        const bar = root() && root().querySelector('.ev-simbar');
        if (!bar) return;
        let n = bar.querySelector('.ev-sim-msg');
        if (!n) { n = document.createElement('div'); n.className = 'ev-sim-msg'; bar.appendChild(n); }
        n.textContent = text;
    }
    // load the made-up season (first use only)
    function simScript() {
        if (window.eventSim) return Promise.resolve();
        return new Promise((ok, fail) => { const sc = document.createElement('script'); sc.src = 'js/event/event-sim.js'; sc.onload = ok; sc.onerror = fail; document.head.appendChild(sc); });
    }
    async function simToggle() {
        clearInterval(S.simTimer);
        S.draw = null; S.simDraw = null; S.drawKind = 'full'; S.notifyMsg = '';
        if (S.sim) { S.sim = null; S.data = null; S.mine = null; S.roster = null; S.group = null; S.view = 'info'; render(); load(); return; }
        S.test = false; S.sim = { t: 0, playing: false }; S.draw = null; S.simDraw = null; S.data = null; S.mine = null; S.roster = null; S.group = 'A';
        render();
        try { await simScript(); await window.eventSim.ready(); } catch { S.sim = null; render(); return; }
        window.eventSim.setOwner(me() || { id: '990000000', username: () => L('你（模擬）', 'You (simulated)') }); // a function: the name follows a language change
        S.sim.t = window.eventSim.START - 2 * 86400000;
        S.view = 'pool';
        load();
    }
    function simGo(t) {
        const E = window.eventSim;
        if (!S.sim || !E) return;
        S.sim.t = Math.max(E.START - 3 * 86400000, Math.min(E.END + 2 * 86400000, t));
        S.mine = null; S.roster = null; S.data = null;
        load();
    }
    function simPlay() {
        if (!S.sim) return;
        S.sim.playing = !S.sim.playing;
        clearInterval(S.simTimer);
        if (S.sim.playing) S.simTimer = setInterval(() => {
            if (!S.sim || !S.sim.playing) return clearInterval(S.simTimer);
            if (S.sim.t >= window.eventSim.END + 86400000) { S.sim.playing = false; clearInterval(S.simTimer); render(); return; }
            simGo(S.sim.t + SIM_STEP);
        }, 900);
        render();
    }

    /* ---------- map numbers after HR / DT (osu!), so players see what they play ---------- */
    const arMs = (ar) => (ar < 5 ? 1800 - 120 * ar : 1200 - 150 * (ar - 5));
    const msAr = (ms) => (ms > 1200 ? (1800 - ms) / 120 : 5 + (1200 - ms) / 150);
    function withMod(p, mode) {
        const v = { cs: p.cs, ar: p.ar, od: p.od, hp: p.hp, bpm: p.bpm, length: p.length };
        if (mode === 'mania') return v;
        if (p.slot === 'HR') { v.cs = Math.min(10, p.cs * 1.3); v.ar = Math.min(10, p.ar * 1.4); v.od = Math.min(10, p.od * 1.4); v.hp = Math.min(10, p.hp * 1.4); }
        if (p.slot === 'DT') { v.ar = msAr(arMs(p.ar) / 1.5); v.od = (80 - (80 - 6 * p.od) / 1.5) / 6; v.bpm = p.bpm * 1.5; v.length = p.length / 1.5; }
        return v;
    }
    const r1 = (x) => (Math.round(x * 10) / 10).toString();
    const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
    function stat(label, base, mod, f = r1) {
        if (base == null) return '';
        const changed = Math.abs(mod - base) > 0.05;
        return `<div><i>${label}</i><b class="${changed ? (mod > base ? 'up' : 'down') : ''}">${f(mod)}${changed ? `<s>${f(base)}</s>` : ''}</b></div>`;
    }

    /* ---------- my scores this round ---------- */
    function myBestSub(pick, round) {
        if (!S.mine) return null;
        const loc = localScores();
        let best = null;
        for (const s of S.mine.subs || []) {
            if (s.round !== round || s.beatmapId !== pick.id || s.mode !== S.mode) continue;
            const v = s.eventScore != null ? s.eventScore : loc[s.replayMd5];
            if (v != null && (best == null || v > best.v)) best = { v, md5: s.replayMd5 };
        }
        return best;
    }
    const myBest = (pick, round) => { const b = myBestSub(pick, round); return b ? b.v : null; };

    /* ---------- render ---------- */
    function render() {
        const el = root();
        if (!el) return;
        needDict();
        keepPlace();
        if (!S.data) {
            el.innerHTML = `<div class="ev"><div class="ev-empty">${S.loading ? L('載入中…', 'Loading…') : esc(S.error || L('活動資料載入失敗', 'Could not load the event'))}</div></div>`;
            return;
        }
        const d = S.data;
        const now = d.now; // open round or null
        const before = nowT() < d.start;
        // a round picked on the timeline (owner 2026-12-21: 熱身輪 could not be looked at after it closed); any opened round
        const opened = before ? 0 : now || d.rounds;
        const peekTo = d.preview ? d.rounds : opened; // the owner's preview: the later rounds open too, for the owner only
        const shownRound = S.pick && S.pick <= peekTo && !d.test ? S.pick : now || (before ? 1 : d.rounds);
        const cdText = before && tbd() ? `<small>${L(`開始日期投票中 · ${START_TBD.ends} UTC 公布 · 同票選比較晚的那天`, `Start day vote · result ${START_TBD.ends} UTC · a tie goes to the later day`)}</small><b class="ev-tbd">${START_TBD.days} ${L('選一天', '(one of these)')}</b>`
            : before ? `<small>${L('第一期開始', 'Season 1 starts')} · ${day(d.start)} 00:00 (UTC)</small><b>${L('還有', 'in')} <span data-left="${d.start}">${left(d.start)}</span></b>`
            : now && d.test && d.practiceEnds ? `<small>${TN()} · ${L('正式活動開始時結束', 'ends when the real event starts')} ${day(d.practiceEnds)} 00:00 (UTC)${d.practiceTbd ? ` · ${L('日期暫定', 'date not final')}` : ''}</small><b>${L('還剩', '')} <span data-left="${d.practiceEnds}">${left(d.practiceEnds)}</span>${L('', ' left')}</b>`
            : now ? `<small>${d.test ? TN() : (localRound(now - 1) || ROUND_FULL[now - 1])} · ${L('截止', 'closes')} ${day(roundEnd(now))} 23:59 (UTC)</small><b>${L('還剩', '')} <span data-left="${roundEnd(now) + 1}">${left(roundEnd(now) + 1)}</span>${L('', ' left')}</b>`
            : `<small>${L('第一期已經結束', 'Season 1 is over')}</small><b>${L('感謝參加！', 'Thanks for playing!')}</b>`;
        const signed = (S.mine && S.mine.modes) || {};
        el.innerHTML = `<div class="ev">
          <div class="ev-top">
            <h1>${L('HAVE FUN !! 伺服器 osu 活動第一期！', 'HAVE FUN !! Server osu! Event #1')}<span class="ev-season">Season 1</span></h1>
            <div class="ev-seg" data-k="mode">${MODES.map((m) => `<button data-v="${m.key}" class="${m.key === S.mode ? 'on' : ''}">${signed[m.key] ? '<span class="ev-mine" title="' + L('你有報名', 'You signed up') + '"></span>' : ''}${m.label}</button>`).join('')}</div>
            <div class="ev-seg" data-k="group">${['A', 'B'].map((g) => `<button data-v="${g}" class="${g === S.group ? 'on' : ''}" ${d.mergedInto && d.mergedInto[g] !== g ? `disabled data-tip-pos="bottom" title="${L('人數不到 3 人，已併到另一組', 'Fewer than 3 players: merged into the other group')}"` : ''}>${groupName(S.mode, g)}</button>`).join('')}</div>
            <div class="ev-cd">${cdText}</div>
          </div>
          ${zh() || LANG() === 'en' || EV_LANGS.includes(LANG()) ? '' : `<div class="ev-lang">🌐 The event page is not in your language yet, so it is shown in English. More languages are coming soon.</div>`}
          ${simAllowed() ? simBar() : ''}
          ${(isOwner() || S.practice) && !S.sim ? `<div class="ev-testbar ${S.test ? 'on' : ''}"><button data-test>${S.test ? L('← 回到正式活動', '← Back to the real event') : S.practice ? L('🧪 練習回合：先試交成績（不算分）', '🧪 Practice round: try handing in (doesn&#39;t count)') : L('🧪 測試回合（只有站長看得到）', '🧪 Test round (owner only)')}</button>${S.test && S.practice ? `<span>${L('<b>練習回合</b>：規則和正式活動一樣，圖池是另外抽的，成績<b>不會</b>算進正式活動。在這裡報名、打圖、交重播，就會看到遊戲裡的成績怎麼換算成活動分數，每一步都有數字可以核對。開放到正式活動開始為止。', '<b>Practice round</b>: the real rules on a pool of its own, and nothing here counts for the real event. Sign up, play, and hand in a replay to see how your in-game result becomes an event score, with every step in numbers to check. Open until the real event starts.')}</span>` : S.test ? `<span>${L('<b>測試回合</b>：規則和正式活動一樣，圖池是另外抽的（已排除正式圖池的所有圖），成績存在另一個地方，不會算進第一期。開放到', '<b>Test round</b>: the real rules on a pool of its own (no map of the real pool), kept apart from season 1. Open until')} ${day(roundEnd(1))} 23:59 (UTC)</span>` : ''}</div>` : ''}
          ${d.test ? '' : `<div class="ev-timeline">${ROUND_ZH.map((_, i) => {
              const r = i + 1, cls = now ? (r < now ? 'done' : r === now ? 'now' : '') : before ? '' : 'done';
              const inner = `<b>${roundName(i)}</b>${day(roundStart(r))} – ${day(roundEnd(r))}`;
              // an opened round is a button: its pool, my scores in it (handing in only in the open one)
              if (r > opened && r <= peekTo) return `<button type="button" class="ev-tl peek${S.view === 'pool' && r === shownRound ? ' sel' : ''}" data-round="${r}" title="${L('站長預覽：這一輪還沒開始，只有你看得到', 'Owner preview: this round has not started; only you can see it')}">${inner}<i class="ev-peek">👁</i></button>`;
              return r <= opened ? `<button type="button" class="ev-tl ${cls}${S.view === 'pool' && r === shownRound ? ' sel' : ''}" data-round="${r}" title="${L('看這一輪的圖池和成績', 'See this round\u0027s pool and scores')}">${inner}</button>` : `<div class="ev-tl ${cls}">${inner}</div>`;
          }).join('')}</div>`}
          <div class="ev-tabs"><button data-view="info" class="${S.view === 'info' ? 'on' : ''}">📖 ${L('活動說明・報名', 'How it works · Sign up')}</button><button data-view="score" class="${S.view === 'score' ? 'on' : ''}">🧮 ${L('計分方式', 'Scoring')}</button><button data-view="who" class="${S.view === 'who' ? 'on' : ''}">👥 ${L('報名名單', 'Players')}${S.roster ? ` <span class="ev-count">${Object.keys(S.roster).length}</span>` : ''}</button><button data-view="prize" class="${S.view === 'prize' ? 'on' : ''}">🎁 ${L('抽獎名單', 'Prizes')}</button><button data-view="pool" class="${S.view === 'pool' ? 'on' : ''}">🎵 ${L('本輪圖池・交成績・排行榜', 'This round · Hand in · Leaderboard')}</button>${fbShown() ? `<button data-view="feedback" class="${FB.status && FB.status.open ? 'ev-tab-new ' : 'ev-tab-owner '}${S.view === 'feedback' ? 'on' : ''}">📝 ${L('回饋', 'Feedback')}</button>` : ''}${isOwner() && !S.sim ? `<button data-view="review" class="ev-tab-owner ${S.view === 'review' ? 'on' : ''}">🛡 ${L('站長檢查', 'Owner review')}${rvPending() ? ` <span class="ev-badge">${rvPending()}</span>` : ''}</button>` : ''}</div>
          ${S.view === 'info' ? infoView() : S.view === 'score' ? scoreView() : S.view === 'who' ? whoView() : S.view === 'prize' ? prizeView() : S.view === 'review' && isOwner() && !S.sim ? reviewView() : S.view === 'feedback' && fbShown() ? feedbackView() : poolView(shownRound, before)}
        </div>`;
        bind();
        // phones: the timeline scrolls sideways; start at the open round
        const tl = el.querySelector('.ev-timeline'), cur = el.querySelector('.ev-tl.now');
        if (tl && cur && tl.scrollWidth > tl.clientWidth) tl.scrollLeft = cur.offsetLeft - tl.offsetLeft;
    }

    function poolView(round, before) {
        const d = S.data;
        const picks = d.pool[round - 1];
        const future = !!d.preview && !d.test && (before || (d.now ? round > d.now : false)); // the owner's preview of a round not open yet
        const past = !future && !d.test && !before && (d.now ? round < d.now : true); // a closed round: looked at, not handed in
        const shut = past || future;
        const rn = S.data.test ? `🧪 ${TN()}` : roundName(round - 1);
        const maps = !picks ? `<div class="ev-empty">${before ? L(`圖池在第一輪開始時（${day(d.start)} 00:00 UTC）公開。先報名吧！`, `The pool is revealed when round 1 opens (${day(d.start)} 00:00 UTC). Sign up meanwhile!`) : L('這一輪的圖池還沒準備好', 'This round\u0027s pool is not ready yet')}</div>`
            : picks.map((p) => {
                const v = withMod(p, S.mode), bs = myBestSub(p, round), best = bs ? bs.v : null;
                const objs = S.mode === 'mania' ? `${(p.circles || 0) + (p.holds || 0)} ${L('個音符', 'notes')}` : `${(p.circles || 0) + (p.sliders || 0) + (p.spinners || 0)} ${L('個物件', 'objects')}`;
                return `<div class="ev-map"><div class="ev-bg" style="background-image:url('https://assets.ppy.sh/beatmaps/${p.setId}/covers/cover@2x.jpg')"></div><div class="ev-ov"></div>
                  <div style="min-width:0">
                    <div class="ev-head"><button type="button" class="ev-play" data-play="${p.setId}" title="${L('試聽', 'Preview')}" aria-label="${L('試聽', 'Preview')}">${typeof playBtnIcon === 'function' ? playBtnIcon() : '▶'}</button><span class="ev-slot ${esc(p.slot)}">${esc(p.slot)}</span><span class="ev-star" style="background:${starColor(p.stars)};color:${p.stars >= 6.5 ? '#ffd966' : '#111'}">${p.stars.toFixed(2)}★</span><a class="ev-t ev-ell" href="https://osu.ppy.sh/b/${p.id}" target="_blank" rel="noopener" title="${L('在 osu! 官網打開這張圖', 'Open this map on the osu! website')}">${esc(p.title)}</a></div>
                    <div class="ev-sub ev-ell"><span class="ev-artist">${esc(p.artist)}</span> · [${esc(p.version)}]${p.creator ? ` · ${L('作圖', 'mapped by')} ${esc(p.creator)}` : ''}</div>
                    <div class="ev-src ev-ell"><a class="ev-id" href="https://osu.ppy.sh/b/${p.id}" target="_blank" rel="noopener" title="${L('在 osu! 官網打開這張圖', 'Open this map on the osu! website')}">ID ${p.id}</a><button class="ev-copy" data-copy="${p.id}" title="${L('複製譜面 ID', 'Copy the beatmap ID')}">${L('複製', 'Copy')}</button> · ${L('出自', 'from')} ${esc(p.src)} · ${objs}</div>
                  </div>
                  <div class="ev-stats">${S.mode === 'mania' ? stat(L('鍵數', 'Keys'), p.cs, v.cs, (x) => `${Math.round(x)}K`) : stat('CS', p.cs, v.cs)}${S.mode === 'mania' || S.mode === 'taiko' ? '' : stat('AR', p.ar, v.ar)}${stat('OD', p.od, v.od)}${stat('HP', p.hp, v.hp)}${stat('BPM', p.bpm, v.bpm, (x) => Math.round(x))}${stat(L('長度', 'Length'), p.length, v.length, mmss)}</div>
                  <div class="ev-score ${best == null ? 'none' : ''}">${best == null ? `<b>${L('還沒打', 'Not played')}</b>` : `<b>${fmt(best)}</b><small>${L('活動分數', 'Event score')}</small>${S.sim || !bs.md5 ? '' : `<button type="button" class="ev-fxbtn" data-fx="${esc(bs.md5)}" data-pid="${p.id}" title="${L('看這個分數怎麼算出來的', 'See how this score was worked out')}">🧮 ${L('算式', 'Formula')}</button>`}`}</div>
                  <div class="ev-act">${have(p.setId) ? `<button class="ev-btn ev-have" data-dl="${p.setId}" title="${L('你已經有這張圖了（按了會再下載一次）', 'You have this map already (click to download it again)')}">✓ ${L('已下載', 'Downloaded')}</button>` : `<button class="ev-btn pink" data-dl="${p.setId}">${L('下載', 'Download')}</button>`}<a class="ev-btn" href="osu://b/${p.id}">${L('在 osu! 開啟', 'Open in osu!')}</a></div></div>`;
            }).join('');
        return `<div class="ev-grid">
          <div class="ev-panel">
            <div class="ev-ptitle"><div>${rn} ${L('圖池', 'pool')} · ${groupName(S.mode, S.group)}</div><span>${L('每張算最好的一次 · 紅色／藍色是開 mod 後的數值', 'Your best play on each map counts · red / blue: values with the mod')}</span></div>
            <div class="ev-note">ⓘ ${L('這裡的分數都是<b>活動分數</b>：網站讀你的重播檔，用活動統一的公式重新算出來的，<b>不是你遊戲裡（本機）顯示的分數</b>，兩個會不一樣。', 'Every score here is an <b>event score</b>: worked out from your replay with the event\u0027s own formula, <b>not the score your game showed</b>. The two differ.')} <button class="ev-link" data-goto="why">${L('為什麼？', 'Why?')}</button></div>
            ${past ? `<div class="ev-past">🔒 ${L('這一輪已經結束，只能看圖池和你的成績，不能再交。', 'This round is over: you can look at its pool and your scores, but not hand in.')}${d.now ? ` <button type="button" class="ev-btn pink" data-round="${d.now}">${L('回到這一輪', 'Back to the current round')} →</button>` : ''}</div>` : ''}
            ${future ? `<div class="ev-past ev-peeknote">👁 ${L('站長預覽：這一輪還沒開始，只有你看得到。玩家要等這一輪開始才會看到這些圖。', 'Owner preview: this round has not started, and only you can see it. Players see these maps when the round opens.')}${d.now ? ` <button type="button" class="ev-btn pink" data-round="${d.now}">${L('回到這一輪', 'Back to the current round')} →</button>` : ''}</div>` : ''}
            ${picks && !shut ? dropZone() : ''}
            ${picks && !shut && !window.osuDesktop ? haveNote() : ''}
            ${picks && !shut ? autoSwitch() : ''}
            <div class="ev-maplist">${maps}</div>
          </div>
          <div class="ev-side">${leaderboard()}${myPanel(round, picks)}</div>
        </div>`;
    }

    // more rounds than fit (owner 2026-12-12: at season end the total was scrolled out of sight):
    // the latest round + the total; 看每一輪 floats the whole table over the page (owner chose A)
    const LB_FIT = 3;
    function leaderboard() {
        const d = S.data;
        const u = authed();
        const rows = d.standings || [];
        const cols = Array.from({ length: d.closed }, (_, i) => i);
        // column heads: Chinese names are short; other languages use the codes (RO32 …) so the table fits
        const rname = (i) => (S.data.test ? L('測試', 'Test') : (/^zh/.test(LANG()) && localRound(i)) || ROUND_CODE[i]);
        /* a round that has ended but is not scored yet (owner 2026-12-24): says it is being scored (the Worker asks
           GitHub to score the moment a round ends, ~5 minutes) instead of only "up to" the round before */
        const scoring = !d.test && d.ended > d.closed;
        const note = d.test ? TN() : scoring ? L(`${localRound(d.ended - 1)}（${ROUND_CODE[d.ended - 1]}）計分中，約 5 分鐘後公布`, `${ROUND_FULL[d.ended - 1]}: scoring, out in about 5 minutes`)
            : d.closed ? L(`到 ${localRound(d.closed - 1)}（${ROUND_CODE[d.closed - 1]}）為止`, `up to ${ROUND_FULL[d.closed - 1]}`) : L('第一輪結束後公布', 'shown after round 1 closes');
        // the owner plays as a tester (owner 2026-12-19): shown, but not numbered and in no prize list
        const TESTER_TIP = L('站長只是測試圖池，不算名次、不參加抽獎', 'The owner only tests the pools: no place, no prizes');
        let n = 0;
        const place = rows.map((p) => (p.tester ? null : ++n));
        const rk = (i) => (place[i] == null ? `<td class="rk" title="${esc(TESTER_TIP)}">–</td>` : `<td class="rk${place[i] === 1 ? ' first' : ''}">${place[i]}</td>`);
        const who = (p) => `<td class="who">${flag(p.cc)} ${esc(p.username)}${p.tester ? ` <span class="ev-tester" title="${esc(TESTER_TIP)}">${L('站長・測試', 'owner · test')}</span>` : ''}</td><td class="orank">${p.rank ? `#${fmt(p.rank)}` : ''}</td>`;
        const whoTh = `<th>${L('玩家', 'Player')}</th><th class="orank">${L('osu! 排名', 'osu! rank')}</th>`;
        const each = (p) => p.rounds.map((r, i) => `${localRound(i) || ROUND_CODE[i]}：${fmt(r.sum)}`).join('\n');
        // phones (owner 2026-12-12): only the latest round and the total fit, the rest is under 看每一輪
        const fit = window.matchMedia('(max-width: 760px)').matches ? 1 : LB_FIT;
        const style = cols.length <= fit || S.lbAll ? 'all' : 'latest';
        let table;
        if (style === 'all') {
            table = `<table class="ev-lb"><thead><tr><th>#</th>${whoTh}${cols.map((i) => `<th>${rname(i)}</th>`).join('')}<th>${L('活動總分', 'Total')}</th></tr></thead><tbody>
              ${rows.map((p, i) => `<tr class="${u && String(u.id) === String(p.id) ? 'me' : ''}">${rk(i)}${who(p)}${p.rounds.map((r) => `<td>${fmt(r.sum)}</td>`).join('')}<td class="tot">${fmt(p.total)}</td></tr>`).join('')}
              </tbody></table>`;
        } else {
            const last = cols.length - 1;
            table = `<table class="ev-lb"><thead><tr><th>#</th>${whoTh}<th>${rname(last)}</th><th>${L('活動總分', 'Total')}</th></tr></thead><tbody>
              ${rows.map((p, i) => `<tr class="${u && String(u.id) === String(p.id) ? 'me' : ''}" title="${esc(each(p))}">${rk(i)}${who(p)}<td>${fmt(p.rounds[last].sum)}</td><td class="tot">${fmt(p.total)}</td></tr>`).join('')}
              </tbody></table>`;
        }
        const toggle = cols.length > fit && (style === 'latest' || S.lbAll) ? `<button class="ev-lbtoggle" data-lball>${S.lbAll ? L('✕ 關閉', '✕ Close') : L(`看每一輪（${cols.length}）`, `Every round (${cols.length})`)}</button>` : '';
        const body = !rows.length || !d.closed ? `<div class="ev-empty">${d.test ? L('練習／測試回合的成績在下一次算分（每小時一次）後顯示在這裡。交成績後馬上看得到的是網站當場算的活動分數和算式。', 'Practice / test round scores show here after the next scoring run (hourly). Right after handing in you see the score your browser worked out, with the formula.') : d.now ? L('這一輪的成績在下一輪開始時公布，在那之前只看得到自己的。', 'This round\u0027s scores are shown when the next round opens; until then you only see your own.') : L('還沒有成績', 'No scores yet')}</div>`
            : table;
        return `<div class="ev-panel${S.lbAll ? ' ev-lb-wide' : ''}"><div class="ev-ptitle">${L('排行榜・活動分數', 'Leaderboard · event score')}<span>${note}</span>${toggle}</div><div class="ev-lbscroll">${body}</div></div>`;
    }

    function myPanel(round, picks) {
        if (!authed() || !S.mine || !S.mine.modes || !S.mine.modes[S.mode] || !picks) return '';
        const bests = picks.map((p) => myBest(p, round));
        const sum = bests.reduce((a, b) => a + (b || 0), 0);
        return `<div class="ev-panel"><div class="ev-ptitle">${L('我這一輪', 'My round')}<span>${L('只有你看得到', 'only you see this')}</span></div>
          <div class="ev-sum"><div><b>${fmt(sum)}</b>${L('目前活動分數', 'event score so far')}</div><div><b>${bests.filter((b) => b != null).length} / ${picks.length}</b>${L('已打', 'played')}</div></div></div>`;
    }

    // rules view, top: sign up. The group of each mode comes from the player's rank in it now
    // (event-register ?ranks), shown before they sign up; no rank -> told so, and the group it gives.
    /* The start day is voted on in the Discord server's #announcement (owner 2026-12-11). While the server says so
       (event-results startVote) the page says the date is not decided and marks every date 暫定; the bot reads the
       vote at 12/14 12:00 UTC and the start moves by itself (netlify/functions/_event-vote.js). */
    const VOTE_CHANNEL = 'https://discord.com/channels/1541884252369453218/1541939776071143577';
    const md = (ms) => { const x = new Date(ms); return `${x.getUTCMonth() + 1}/${x.getUTCDate()}`; };
    const tbd = () => !S.data.test && !!S.data.startVote;
    const START_TBD = { get ends() { return `${md(S.data.startVote.endsAt)} 12:00`; }, get days() { return S.data.startVote.days.map(md).join(' · '); } };
    const startDay = () => (tbd() ? `${day(S.data.start)}${L('（暫定）', ' (not final)')}` : day(S.data.start));
    function signupBlock() {
        const u = authed();
        const d = S.data;
        const end = signupEnd(); // sign-up stays open until round 1 ends (owner 2026-12-12); the test round never closes
        const open = d.test || nowT() <= end;
        const due = open && tbd() ? `<div class="ev-due ev-due-tbd">🗳️ ${L(`開始日期投票中：到 Discord 伺服器的 <a href="${VOTE_CHANNEL}" target="_blank" rel="noopener">#announcement</a> 投票，下面的日期都是暫定`, `Vote for the start day in the Discord server's <a href="${VOTE_CHANNEL}" target="_blank" rel="noopener">#announcement</a>; the dates below are not final`)}</div>`
            : open && !d.test ? `<div class="ev-due">⏳ ${L('距離報名截止還有', 'Sign-up closes in')} <b data-left="${end + 1}">${left(end + 1)}</b><small>${L(`截止：${day(end)} 23:59 (UTC)，也就是第一輪結束的時候`, `${day(end)}, 23:59 UTC, when round 1 ends`)}</small></div>` : '';
        const head = (sub) => `<div class="ev-ptitle">✍️ ${L('報名參加', 'Sign up')}<span>${sub}</span></div>${due}`;
        if (nowT() > roundEnd(d.rounds)) return `<div class="ev-panel ev-signup-big">${head('')}<div class="ev-signup">${L('第一期已經結束，下一期再見！', 'Season 1 is over. See you next season!')}</div></div>`;
        if (!open) {
            const mine = (S.mine && S.mine.modes) || {};
            const list = MODES.filter((m) => mine[m.key]).map((m) => `${m.label} · ${groupName(m.key, mine[m.key].group)}`).join('、');
            return `<div class="ev-panel ev-signup-big closed">${head('')}<div class="ev-signup ev-signup-row"><div><b>${L('第一期報名已經截止', 'Sign-up for season 1 has closed')}</b>（${day(end)} 23:59 UTC）。${list ? L(`你報名了：${list}`, `You are in: ${list}`) : L('下一期開放報名時會在這裡公布。', 'Sign-up for the next season will open here.')}</div>
              ${list ? `<button class="ev-btn pink" data-view="pool" style="margin-left:auto">${L('去本輪圖池交成績', 'Go to this round and hand in')} →</button>` : ''}</div>${list ? `<div class="ev-signup ev-leaves">${MODES.filter((m) => mine[m.key]).map(leaveBtn).join('')}<span class="ev-msg" id="ev-signup-msg"></span></div><div class="ev-signup">${altBlock()}</div>` : ''}</div>`;
        }
        // signed out: one slim bar (owner 2026-12-11, option A: the rules fit one screen)
        if (!u) return `<div class="ev-panel ev-signup-big ev-signup-slim">${head('')}
          <div class="ev-signup ev-signup-row"><div><b class="ev-free">${L('免費參加 · 不用加入 Discord · 四個模式可以同時報名', 'Free · no need to join the Discord · you can sign up for several modes')}</b><br>${L('用 osu! 帳號登入，勾選要參加的模式。網站會自動查你在那個模式<b>現在的排名</b>，幫你分組。', 'Sign in with your osu! account and tick your modes. The site looks up <b>your current rank</b> in each mode and puts you in a group.')}</div>
          <a class="ev-btn pink" href="/.netlify/functions/osu-login">${L('用 osu! 登入', 'Sign in with osu!')}</a></div></div>`;
        const signed = (S.mine && S.mine.modes) || {};
        const R = S.ranks && S.ranks.ranks;
        const cards = MODES.map((m) => {
            const me = signed[m.key];
            const r = R && R[m.key];
            const g = (x) => `<b class="ev-grp">${groupName(m.key, x)}${L(' 組', ' group')}</b>`;
            let body;
            if (me) body = `<div class="ev-ok">✓ ${L('已報名', 'Signed up')}</div><div>${g(me.group)}</div><small>${me.rank ? L(`報名時 #${fmt(me.rank)}`, `rank #${fmt(me.rank)} at sign-up`) : L('報名時沒有排名', 'no rank at sign-up')}</small>`;
            else if (!R) body = `<small>${L('查詢排名中…', 'Looking up your rank…')}</small>`;
            else if (!r || r.failed) body = `<small>${L('現在查不到排名，報名時會再查一次', 'Could not look up your rank now; it is checked again when you sign up')}</small>`;
            else if (r.rank) body = `<div class="ev-rank">#${fmt(r.rank)}</div><div>→ ${g(r.group)}</div>`;
            else body = `<div class="ev-warn">${L('偵測不到你在這個模式的排名', 'No rank found in this mode')}</div><small>${L(`可能還沒在 ${m.label} 打過排名圖，或太久沒玩。報名的話會分到`, `Maybe you haven't played ranked ${m.label} maps, or not for a long time. Signing up puts you in`)}</small><div>${g('B')}</div>`;
            // test round: the owner picks the group (a signed-up mode switches at once)
            const cur = (me && me.group) || (S.tgroups && S.tgroups[m.key]) || (r && r.group) || 'B';
            const tg = d.test && isOwner() ? `<div class="ev-tg">${L('測試組別', 'Test group')}：${['A', 'B'].map((x) => `<button type="button" class="ev-mini ${x === cur ? 'on' : ''}" data-tg="${m.key}:${x}">${groupName(m.key, x)}</button>`).join('')}</div>` : '';
            const btn = me ? leaveBtn(m) : `<button type="button" class="ev-btn pink ev-mjoin" data-join="${m.key}">${L(`報名 ${m.label}`, `Sign up for ${m.label}`)}</button>`;
            return `<div class="ev-mcard ${me ? 'done' : ''}"><span class="ev-mname"><img src="${m.icon}" alt="">${m.label}</span>${body}${tg}${btn}</div>`;
        }).join('');
        const all = MODES.every((m) => signed[m.key]);
        const any = MODES.some((m) => signed[m.key]);
        return `<div class="ev-panel ev-signup-big">${head(L(`${esc(u.username)} · 網站自動查你每個模式現在的排名來分組`, `${esc(u.username)} · your group in each mode follows your current rank there`))}
          <div class="ev-signup"><div class="ev-mcards">${cards}</div>
            <div class="ev-signup-row">${all ? `<span>${L('四個模式都報名好了！', 'You are signed up for all four modes!')}</span>` : MODES.filter((m) => !signed[m.key]).length > 1 ? `<button class="ev-btn" data-signup>${L(`全部報名（剩下的 ${MODES.filter((m) => !signed[m.key]).length} 個模式）`, `Sign up for all (the ${MODES.filter((m) => !signed[m.key]).length} modes left)`)}</button>` : ''}
              <span class="ev-msg" id="ev-signup-msg"></span>
              ${any && d.now ? `<button class="ev-btn" data-view="pool" style="margin-left:auto">${L('去本輪圖池交成績', 'Go to this round and hand in')} →</button>` : ''}</div>
            <small>${L('分組以報名當下的排名為準，之後排名變了也不會換組。', 'The rank when you sign up decides your group; it does not change later.')}</small>${any ? altBlock() : ''}</div></div>`;
    }

    /* 私服帳號 (owner 2026-12-11): a signed-up player who plays on Akatsuki or Mamestagram under another name binds it,
       so replays played there count (event-register.js, body.alt). Proof: a code on their userpage on that server. */
    const ALT_SERVERS = [['akatsuki', 'Akatsuki'], ['mamestagram', 'Mamestagram']];
    const ALT_PROFILE = { akatsuki: (id) => `https://akatsuki.gg/u/${id}`, mamestagram: (id) => `https://web.mamesosu.net/profile/${id}` };
    function altBlock() {
        if (!S.sim && !authed()) return '';
        const alts = (S.mine && S.mine.alts) || {};
        const rows = ALT_SERVERS.map(([k, label]) => {
            const a = alts[k];
            if (a) return `<span class="ev-alt done">${label}：<a href="${ALT_PROFILE[k](encodeURIComponent(a.id))}" target="_blank" rel="noopener"><b>${esc(a.name)}</b></a> ✓ <button type="button" class="ev-mini" data-altrm="${k}">${L('解除', 'Unbind')}</button></span>`;
            return `<button type="button" class="ev-mini ${S.altOpen === k ? 'on' : ''}" data-alt="${k}">${L(`綁定 ${label}`, `Bind ${label}`)}</button>`;
        }).join('');
        const open = S.altOpen && !alts[S.altOpen] ? ALT_SERVERS.find(([k]) => k === S.altOpen) : null;
        const form = open ? `<div class="ev-altform">
              <ol><li>${L('複製這組驗證碼：', 'Copy this code:')} <code>${S.altCode || '…'}</code>${S.altCode ? ` <button type="button" class="ev-mini" data-copy="${S.altCode}">${L('複製', 'Copy')}</button>` : ''}</li>
              <li>${altWhere(open[0])}</li>
              <li>${L(`輸入你在 ${open[1]} 上的名字，按驗證（驗證好之後可以把驗證碼刪掉）`, `Enter your name on ${open[1]} and verify (you can remove the code afterwards)`)}</li></ol>
              <div class="ev-signup-row"><input type="text" maxlength="32" id="ev-altname" placeholder="${L(`${open[1]} 上的名字`, `Your name on ${open[1]}`)}" value="${esc(S.altName || '')}"><button type="button" class="ev-btn pink" data-altgo="${open[0]}">${L('驗證', 'Verify')}</button><span class="ev-msg" id="ev-alt-msg"></span></div></div>` : '';
        return `<div class="ev-alts"><div class="ev-signup-row"><b>🔗 ${L('私服帳號', 'Private servers')}</b>${rows}</div>
            <small>${L('在 Akatsuki 或 Mamestagram 用不同的名字玩？綁定之後，用那個名字打的重播也能交。Relax、Autopilot 一樣不算。', 'Play on Akatsuki or Mamestagram under another name? Bind it, and replays played with that name count too. Relax and Autopilot still don\u0027t.')}</small>${form}</div>`;
    }
    // where each server keeps the "about me" text the code goes in (Mamestagram: owner's screenshot 2026-12-11)
    function altWhere(k) {
        const link = (url, label) => `<a href="${url}" target="_blank" rel="noopener">${label}</a>`;
        if (k === 'mamestagram') {
            const site = link('https://web.mamesosu.net', 'web.mamesosu.net');
            return L(`打開 ${site}，按右上角你的名字進到自己的個人頁，在下面的「ABOUT ME」按右邊的「Edit」，把驗證碼貼進去並存檔`, `Open ${site}, click your name at the top right to open your profile, press "Edit" next to "ABOUT ME" further down, paste the code there and save`);
        }
        const site = link('https://akatsuki.gg/settings/userpage', 'akatsuki.gg'); // straight to the editor (checked with the owner's account 2026-12-11)
        return L(`打開 ${site}，到設定（Settings）裡的「Userpage」，把驗證碼貼進去並存檔`, `Open ${site}, go to "Userpage" in your Settings, paste the code there and save`);
    }
    async function altPost(alt) {
        const u = authed();
        return getJSON('event-register', { method: 'POST', headers: { Authorization: `Bearer ${u.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ alt }) });
    }

    async function loadRanks() {
        const u = authed();
        if (!u || S.ranksFor === u.id) return;
        S.ranksFor = u.id;
        try { S.ranks = await getJSON('event-register?ranks', { headers: { Authorization: `Bearer ${u.token}` } }); } catch { S.ranks = { ranks: {} }; }
        if (S.view === 'info') render();
    }

    // In a browser the page can't look into the osu! folder: say what 已下載 means here, and let the visitor pick osu!.db
    function haveNote() {
        const at = (() => { try { return Number(localStorage.getItem('osu_local_db_synced_at')) || 0; } catch { return 0; } })();
        const when = at ? ` ${L('（上次選：', '(last picked ')}${new Date(at).toLocaleDateString(LOCALE())}${L('）', ')')}` : '';
        return `<div class="ev-havenote">ⓘ ${L('用瀏覽器開時，「✓ 已下載」只認得在本站下載過的圖。選你的 osu!.db 可以檢查你已經有哪些圖（檔案只在你的瀏覽器裡讀，不會上傳；lazer 沒有這個檔）', 'In a browser, "✓ Downloaded" only knows maps you downloaded from this site. Pick your osu!.db to check which maps you already have (it is read in your browser only, never uploaded; lazer has no such file)')}${when}
            <button class="ev-mini" data-pickdb>${L('選擇 osu!.db…', 'Choose osu!.db…')}</button><button class="ev-mini" data-dbpath title="${esc(typeof LOCAL_DB_PATH === 'string' ? LOCAL_DB_PATH : '')}">${L('複製檔案位置', 'Copy its location')}</button></div>`;
    }
    function dropZone() {
        const d = S.data;
        const ok = d.now && authed() && S.mine && S.mine.modes && S.mine.modes[S.mode];
        const closed = !d.test && nowT() > signupEnd(); // the test round's sign-up never closes
        const why = !d.now ? L('回合開放時才能交成績', 'You can hand in replays while a round is open')
            : !authed() ? L('登入並報名後才能交成績', 'Sign in and sign up to hand in replays')
            : closed ? L(`你沒有報名 ${MODES.find((m) => m.key === S.mode).label}（報名已經截止）`, `You are not signed up for ${MODES.find((m) => m.key === S.mode).label} (sign-up has closed)`)
            : L(`報名 ${MODES.find((m) => m.key === S.mode).label} 之後才能交成績`, `Sign up for ${MODES.find((m) => m.key === S.mode).label} to hand in replays`);
        return `<div class="ev-drop ${ok ? '' : 'off'}" data-drop><span class="ev-drop-icon">⬆</span>
          <div><b>${L('交成績：把重播檔（.osr）拖到這裡，或點這裡選檔案', 'Hand in: drop your replays (.osr) here, or click to pick them')}</b>
          <span>${ok ? L('一次可以放好幾個 · 交出後會顯示活動分數和遊戲裡的分數，兩個不一樣是正常的', 'Several at once is fine · you will see the event score and the game\u0027s score; they differ, that\u0027s expected') : why}</span>
          <small>${L('stable 的重播自動存在 osu! 資料夾的 Data\\r；lazer 請在結算畫面匯出', 'stable saves replays in your osu! folder under Data\\r; on lazer, export from the results screen')}</small></div>
          ${ok ? '' : (!authed() || closed ? '' : `<button class="ev-btn pink" data-view="info">${L('去報名', 'Sign up')} →</button>`)}</div>`;
    }

    /* ---------- 報名名單: who signed up, per mode, both groups side by side (netlify/functions/event-register.js GET) ---------- */
    async function loadRoster() {
        if (S.rosterLoading) return;
        S.rosterLoading = true;
        try { S.roster = (await getJSON(withTest('event-register'))).roster || {}; S.rosterAt = Date.now(); } catch (err) { S.rosterErr = err.message; }
        S.rosterLoading = false;
        render();
    }
    function whoView() {
        // new sign-ups show up without reopening the page or the app: older than a minute, it is fetched again in the
        // background (the old list stays on screen meanwhile)
        if (S.roster && !S.rosterLoading && Date.now() - (S.rosterAt || 0) > 60000) setTimeout(loadRoster, 0);
        if (!S.roster) { if (!S.rosterLoading) loadRoster(); return `<div class="ev-panel ev-empty">${S.rosterErr ? esc(S.rosterErr) : L('載入名單中…', 'Loading the players…')}</div>`; }
        const m = MODES.find((x) => x.key === S.mode) || MODES[0];
        const all = Object.entries(S.roster).map(([id, p]) => ({ id, ...p }));
        const q = (S.whoQ || '').trim().toLowerCase();
        const inMode = all.filter((p) => p.modes && p.modes[m.key]);
        const me = authed();
        const row = (p) => {
            const reg = p.modes[m.key];
            const others = MODES.filter((x) => x.key !== m.key && p.modes[x.key]).map((x) => `<img class="ev-wmode" src="${x.icon}" alt="${x.label}" title="${x.label} · ${groupName(x.key, p.modes[x.key].group)}">`).join('');
            const flag = p.cc && typeof flagUrl === 'function' ? `<img class="ev-wflag" src="${flagUrl(p.cc)}" alt="${esc(p.cc.toUpperCase())}" title="${esc(p.cc.toUpperCase())}" loading="lazy" onerror="this.remove()">` : '';
            return `<li class="${me && String(me.id) === p.id ? 'me' : ''}"><img class="ev-wava" src="https://a.ppy.sh/${encodeURIComponent(p.id)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">${flag}
              <a class="ev-wname" href="https://osu.ppy.sh/users/${encodeURIComponent(p.id)}" target="_blank" rel="noopener">${esc(p.username)}</a><span class="ev-wother">${others}</span>
              <span class="ev-wrank">${reg.rank ? `#${fmt(reg.rank)}` : `<em>${L('沒有排名', 'no rank')}</em>`}</span></li>`;
        };
        const col = (g) => {
            const list = inMode.filter((p) => p.modes[m.key].group === g).sort((a, b) => (a.modes[m.key].rank || 9e9) - (b.modes[m.key].rank || 9e9));
            const shown = q ? list.filter((p) => String(p.username).toLowerCase().includes(q)) : list;
            return `<div class="ev-panel ev-wcol"><div class="ev-ptitle">${m.label} · ${groupName(m.key, g)}${L(' 組', ' group')}<span>${L(`${list.length} 人`, `${list.length} player${list.length === 1 ? '' : 's'}`)}</span></div>
              ${shown.length ? `<ol class="ev-wlist">${shown.map(row).join('')}</ol>` : `<div class="ev-empty">${q ? L('沒有符合的玩家', 'No player matches') : L('這一組還沒有人報名', 'Nobody in this group yet')}</div>`}</div>`;
        };
        // big mode buttons with their counts; the chosen mode's total and each group's count beside them
        const modeBtns = `<button type="button" class="ev-wmodebtn ${S.whoAll ? 'on' : ''}" data-wall>👥 ${L('全部', 'All')}<b>${all.filter((p) => p.modes && Object.keys(p.modes).length).length}</b></button>` + MODES.map((x) => `<button type="button" class="ev-wmodebtn ${!S.whoAll && x.key === m.key ? 'on' : ''}" data-wmode="${x.key}"><img src="${x.icon}" alt="">${x.label}<b>${all.filter((p) => p.modes && p.modes[x.key]).length}</b></button>`).join('');
        const nG = (g) => inMode.filter((p) => p.modes[m.key].group === g).length;
        const sum = `<span class="ev-wsum">${L(`${m.label} 共 <b>${inMode.length}</b> 人`, `${m.label}: <b>${inMode.length}</b> player${inMode.length === 1 ? '' : 's'}`)} · ${groupName(m.key, 'A')}${L('組', ' group')} <b>${nG('A')}</b> · ${groupName(m.key, 'B')}${L('組', ' group')} <b>${nG('B')}</b><small>${L(`（全部模式共 ${all.length} 人報名）`, ` (${all.length} signed up in all)`)}</small></span>`;
        if (S.whoAll) return whoAllView(all, modeBtns, q, me);
        return `<div class="ev-who">
            <div class="ev-wbar"><div class="ev-wmodes">${modeBtns}</div>${sum}
              <input type="search" class="ev-wq" data-whoq value="${esc(S.whoQ || '')}" placeholder="🔍 ${L('找玩家', 'Find a player')}" autocomplete="off"></div>
            <div class="ev-wcols">${col('A')}${col('B')}</div>
            <small class="ev-wnote">${L('排名是報名當下的全球排名。上面切換模式；右邊的小圖示是這位玩家也報名的其他模式。一組不到 3 人的話，活動開始時會併到另一組。', 'Ranks are global ranks at sign-up. Switch the mode at the top; the small icons are the other modes a player signed up for. A group of fewer than 3 players joins the other group when the event starts.')}</small></div>`;
    }

    // 👥 everyone signed up, once each, with every mode they play and its group (owner 2026-12-11)
    function whoAllView(all, modeBtns, q, me) {
        const list = all.filter((p) => p.modes && Object.keys(p.modes).length).sort((a, b) => String(a.username).localeCompare(String(b.username), undefined, { sensitivity: 'base' }));
        const shown = q ? list.filter((p) => String(p.username).toLowerCase().includes(q)) : list;
        const row = (p) => {
            const flag = p.cc && typeof flagUrl === 'function' ? `<img class="ev-wflag" src="${flagUrl(p.cc)}" alt="${esc(p.cc.toUpperCase())}" title="${esc(p.cc.toUpperCase())}" loading="lazy" onerror="this.remove()">` : '';
            const modes = MODES.filter((x) => p.modes[x.key]).map((x) => { const r = p.modes[x.key]; return `<span class="ev-wtag" title="${x.label} · ${groupName(x.key, r.group)}${L(' 組', ' group')}${r.rank ? ' · #' + fmt(r.rank) : ''}"><img src="${x.icon}" alt="${x.label}">${GROUPS[x.key][r.group === 'B' ? 1 : 0]}</span>`; }).join('');
            return `<li class="${me && String(me.id) === p.id ? 'me' : ''}"><img class="ev-wava" src="https://a.ppy.sh/${encodeURIComponent(p.id)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">${flag}
              <a class="ev-wname" href="https://osu.ppy.sh/users/${encodeURIComponent(p.id)}" target="_blank" rel="noopener">${esc(p.username)}</a><span class="ev-wtags">${modes}</span></li>`;
        };
        const per = MODES.map((x) => `${x.label} <b>${list.filter((p) => p.modes[x.key]).length}</b>`).join(' · ');
        return `<div class="ev-who">
            <div class="ev-wbar"><div class="ev-wmodes">${modeBtns}</div><span class="ev-wsum">${L(`共 <b>${list.length}</b> 位玩家`, `<b>${list.length}</b> player${list.length === 1 ? '' : 's'}`)} · ${per}</span>
              <input type="search" class="ev-wq" data-whoq value="${esc(S.whoQ || '')}" placeholder="🔍 ${L('找玩家', 'Find a player')}" autocomplete="off"></div>
            <div class="ev-panel ev-wcol"><div class="ev-ptitle">👥 ${L('全部報名的玩家', 'Everyone signed up')}<span>${L('依名字排序', 'by name')}</span></div>
              ${shown.length ? `<ol class="ev-wlist ev-wall">${shown.map(row).join('')}</ol>` : `<div class="ev-empty">${q ? L('沒有符合的玩家', 'No player matches') : L('還沒有人報名', 'Nobody has signed up yet')}</div>`}</div>
            <small class="ev-wnote">${L('每位玩家後面是他報名的模式和組別（滑鼠移上去看報名時的排名）。點上面的模式可以看那個模式每一組的名單。', 'After each player: the modes they signed up for and their group (hover for the rank at sign-up). Pick a mode above for its groups.')}</small>
        </div>`;
    }

    /* ---------- owner review (站長檢查), owner only: netlify/functions/event-review.js ---------- */
    const OWNER_ID = '26696007'; // same account as CHAT_OWNER_OSU_ID; the server checks it again
    const isOwner = () => { const u = authed(); return !!(u && String(u.id) === OWNER_ID); };
    const RV = { data: null, loading: false, filter: 'todo', mode: 'all', round: null, q: '', armed: null, msg: '' }; // round: null = the open one at first
    const rvDecision = (x) => RV.data && RV.data.review.replays[x.replayMd5] && RV.data.review.replays[x.replayMd5].decision;
    const rvDq = (id) => RV.data && RV.data.review.players[id] && RV.data.review.players[id].dq;
    const rvPending = () => (RV.data ? RV.data.subs.filter((x) => x.flagged && !rvDecision(x) && !rvDq(x.id)).length : 0);
    async function loadReview() {
        const u = authed();
        if (!isOwner() || RV.loading) return;
        RV.loading = true;
        try { RV.data = await getJSON('event-review', { headers: { Authorization: `Bearer ${u.token}` } }); RV.msg = ''; } catch (err) { RV.msg = err.message; }
        RV.loading = false;
        render();
    }
    async function rvPost(body) {
        const u = authed();
        try {
            const r = await getJSON('event-review', { method: 'POST', headers: { Authorization: `Bearer ${u.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
            RV.data.review = r.review; RV.msg = '';
        } catch (err) { RV.msg = err.message; }
        RV.armed = null;
        render();
    }
    async function rvWatch(id, md5, btn) {
        const u = authed();
        btn.disabled = true; btn.textContent = '…';
        try {
            const r = await getJSON(`event-review?id=${encodeURIComponent(id)}&osr=${md5}`, { headers: { Authorization: `Bearer ${u.token}` } });
            const bin = atob(r.osr), bytes = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
            if (typeof window.loadReplayFile !== 'function') throw new Error('replay player missing');
            await window.loadReplayFile(new File([bytes], `${md5}.osr`));
        } catch (err) { RV.msg = err.message; render(); }
        btn.disabled = false; btn.textContent = `▶ ${L('看重播', 'Watch')}`;
    }

    function reviewView() {
        if (!RV.data) { loadReview(); return `<div class="ev-empty">${RV.msg ? esc(RV.msg) : L('載入中…', 'Loading…')}</div>`; }
        const all = RV.data.subs;
        const MODE_LABEL = { standard: 'osu!', taiko: 'Taiko', catch: 'Catch', mania: 'Mania' };
        const dqs = Object.entries(RV.data.review.players).filter(([, v]) => v.dq).map(([id]) => ({ id, name: (all.find((x) => x.id === id) || {}).username || id }));
        const q = RV.q.trim().toLowerCase();
        // one round at a time (owner 2026-12-21: 400+ replays at once was too much); starts on the open round
        if (RV.round == null) RV.round = (S.data && !S.data.test && S.data.now) || 'all';
        const inRound = (x) => RV.round === 'all' || x.round === RV.round;
        const perRound = {}, todoRound = {};
        for (const x of all) {
            perRound[x.round] = (perRound[x.round] || 0) + 1;
            if (x.flagged && !rvDecision(x) && !rvDq(x.id)) { todoRound[x.round] = (todoRound[x.round] || 0) + 1; todoRound.all = (todoRound.all || 0) + 1; }
        }
        // a round with replays still to check says so, so none is missed while another round is shown
        const R = (r, label) => `<button data-rvr="${r}" class="${RV.round === r ? 'on' : ''}" ${todoRound[r] ? `title="${L(`${todoRound[r]} 份待處理`, `${todoRound[r]} to check`)}"` : ''}>${label} <b>${r === 'all' ? all.length : perRound[r] || 0}</b>${todoRound[r] ? `<i class="ev-rvtodo">⚠${todoRound[r]}</i>` : ''}</button>`;
        const scope = all.filter(inRound);
        const count = { todo: scope.filter((x) => x.flagged && !rvDecision(x) && !rvDq(x.id)).length, flagged: scope.filter((x) => x.flagged).length, ok: 0, reject: 0, all: scope.length };
        for (const x of scope) { const dcs = rvDecision(x); if (dcs) count[dcs]++; }
        const rows = all.filter((x) => inRound(x) && (RV.filter === 'todo' ? x.flagged && !rvDecision(x) && !rvDq(x.id)
            : RV.filter === 'flagged' ? x.flagged : RV.filter === 'ok' || RV.filter === 'reject' ? rvDecision(x) === RV.filter : true)
            && (RV.mode === 'all' || x.mode === RV.mode) && (!q || String(x.username).toLowerCase().includes(q)))
            .sort((a, b) => (b.flagged - a.flagged) || (b.submittedAt - a.submittedAt));
        const when = (t) => (t ? new Date(t).toLocaleString(LOCALE(), { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'UTC' }) : '—');
        const F = (k, label) => `<button data-rvf="${k}" class="${RV.filter === k ? 'on' : ''}">${label} <b>${count[k]}</b></button>`;
        const body = rows.map((x) => {
            const dcs = rvDecision(x), dq = rvDq(x.id);
            const why = x.error ? `<span class="bad">${L('算分失敗', 'Scoring failed')}：${esc(x.error)}</span>`
                : x.flagged ? `<span class="warn">${L('判定跟遊戲差', 'Judged differently')} ${(x.mismatch * 100).toFixed(1)}%</span>` : '<span class="dim">—</span>';
            const state = dq ? `<span class="ev-st reject">${L('已取消資格', 'Disqualified')}</span>`
                : dcs === 'ok' ? `<span class="ev-st ok">✓ ${L('通過', 'OK')}</span>` : dcs === 'reject' ? `<span class="ev-st reject">✗ ${L('作廢', 'Rejected')}</span>`
                : x.flagged ? `<span class="ev-st todo">${L('待處理', 'To check')}</span>` : `<span class="dim">${L('自動通過', 'Auto OK')}</span>`;
            const armDq = RV.armed === `dq:${x.id}`;
            return `<tr class="${x.flagged && !dcs && !dq ? 'todo' : ''}">
              <td><div class="ev-rvp">${flag(x.cc)} <b>${esc(x.username)}</b></div><button class="ev-mini ${armDq ? 'armed' : ''}" data-rvdq="${x.id}">${dq ? L('恢復資格', 'Reinstate') : armDq ? L('再按一次確定取消資格', 'Click again to disqualify') : L('取消資格', 'Disqualify')}</button></td>
              <td>${MODE_LABEL[x.mode] || x.mode} <br><span class="dim">${localRound(x.round - 1) || ROUND_CODE[x.round - 1]} · <span class="ev-slot ${esc(x.slot)}">${esc(x.slot)}</span></span></td>
              <td class="ev-rvmap"><b>${esc(x.title || '#' + x.beatmapId)}</b> <br><span class="dim">[${esc(x.version || '')}]</span></td>
              <td class="num" data-l="${L('活動分數', 'Event')}"><b>${x.score != null ? fmt(x.score) : '—'}</b>${x.best ? ` <br><span class="ev-best">★ ${L('計入中', 'counts')}</span>` : ''}</td>
              <td class="num" data-l="${L('遊戲分數', 'Game')}">${x.gameScore != null ? fmt(x.gameScore) : '—'}</td>
              <td class="num" data-l="${L('準確率', 'Acc')}">${x.accuracy != null ? (x.accuracy * 100).toFixed(2) + '%' : '—'}</td>
              <td class="num" data-l="Combo">${x.maxCombo != null ? x.maxCombo : '—'} / ${x.gameMaxCombo != null ? x.gameMaxCombo : '—'}</td>
              <td>${esc((x.mods || []).join ? x.mods.join('') : x.mods)} <br><span class="dim">${x.client === 'lazer' ? 'lazer' : 'stable'}</span></td>
              <td class="dim">${when(x.playedAt)} <br>${when(x.submittedAt)}</td>
              <td>${why}</td>
              <td>${state}</td>
              <td class="ev-rvact"><button class="ev-mini" data-rvwatch="${x.id}|${x.replayMd5}">▶ ${L('看重播', 'Watch')}</button>
                <button class="ev-mini ok ${dcs === 'ok' ? 'on' : ''}" data-rvset="${x.replayMd5}|${dcs === 'ok' ? '' : 'ok'}">✓</button>
                <button class="ev-mini reject ${dcs === 'reject' ? 'on' : ''}" data-rvset="${x.replayMd5}|${dcs === 'reject' ? '' : 'reject'}">✗</button></td></tr>`;
        }).join('');
        return `<div class="ev-panel ev-review">
          <div class="ev-ptitle">🛡 ${L('站長檢查', 'Owner review')}<span>${L('只有你看得到 · 最後算分', 'only you see this · last scored')} ${when(RV.data.scoredAt)} (UTC) · ${L('通過／作廢／取消資格會在下一次算分（每小時）後反映到排行榜', 'decisions reach the leaderboard at the next scoring run (hourly)')}</span></div>
          <div class="ev-rvbar">
            <div class="ev-seg">${F('todo', L('待處理', 'To check'))}${F('flagged', L('被標記', 'Flagged'))}${F('ok', L('通過', 'OK'))}${F('reject', L('作廢', 'Rejected'))}${F('all', L('全部成績', 'All'))}</div>
            <div class="ev-seg ev-rvrounds">${R('all', L('全部輪次', 'All rounds'))}${ROUND_CODE.map((c, i) => R(i + 1, localRound(i) || c)).join('')}</div>
            <div class="ev-seg">${['all', 'standard', 'taiko', 'catch', 'mania'].map((m) => `<button data-rvm="${m}" class="${RV.mode === m ? 'on' : ''}">${m === 'all' ? L('全部模式', 'All modes') : MODE_LABEL[m]}</button>`).join('')}</div>
            <input class="ev-rvq" placeholder="${L('找玩家', 'Find a player')}" value="${esc(RV.q)}">
            <button class="ev-btn" data-rvreload>↻ ${L('重新整理', 'Reload')}</button>
            ${RV.msg ? `<span class="ev-msg bad">${esc(RV.msg)}</span>` : ''}
          </div>
          ${dqs.length ? `<div class="ev-rvdq">${L('已取消資格', 'Disqualified')}：${dqs.map((p) => `<b>${esc(p.name)}</b> <button class="ev-mini" data-rvdq="${p.id}">${L('恢復', 'Reinstate')}</button>`).join('　')}</div>` : ''}
          <div class="ev-small" style="padding:0 14px 8px">${L('被標記 = 算分失敗，或網站重新判定的結果跟遊戲差超過 2%（可能是判定差異，也可能是改過的重播）。✓ 通過：照常計分；✗ 作廢：這份重播不算分。「計入中」= 這份是他這張圖目前最好的一次。', 'Flagged = scoring failed, or the site judged it more than 2% differently from the game (a judging difference, or an edited replay). ✓ OK: counts as usual; ✗ Rejected: this replay never counts. "counts" = currently their best on that map.')}</div>
          ${`<div class="ev-rvscroll">${rows.length ? `<table class="ev-rv"><thead><tr><th>${L('玩家', 'Player')}</th><th>${L('模式・輪・格', 'Mode · round')}</th><th>${L('圖', 'Map')}</th><th>${L('活動分數', 'Event')}</th><th>${L('遊戲分數', 'Game')}</th><th>${L('準確率', 'Acc')}</th><th>Combo ${L('活動／遊戲', 'event / game')}</th><th>Mod</th><th>${L('打的時間／交出', 'Played / handed in')} (UTC)</th><th>${L('原因', 'Why')}</th><th>${L('狀態', 'State')}</th><th></th></tr></thead><tbody>${body}</tbody></table>`
              : `<div class="ev-empty">${RV.filter === 'todo' ? L('沒有待處理的成績 🎉', 'Nothing to check 🎉') : L('沒有符合的成績', 'Nothing here')}</div>`}</div>`}
        </div>`;
    }

    // the prize draws' lists (scripts/event-score.mjs writes them each hour)
    /* 🎁 抽獎名單 (owner 2026-12-12: its own tab, right of 報名名單, for everyone). Made here from the published
       standings (event-results, the same as the leaderboard), so it only ever shows rounds whose results are out:
       nothing of the open round leaks. At the end every round is out and the lists are final.
         🏆 champion: first by total in each group of each mode (changes as totals add up, final after the GF);
         📅 full attendance: in at least one mode, every map of every published round has a counted score (3 drawn);
         🎟 taking part: at least one counted score (1 drawn). Champions are left out of both draws. */
    async function loadPrizes() {
        if (S.prizesLoading) return;
        S.prizesLoading = true;
        try {
            const champions = [], champ = new Set(), full = new Map(), part = new Map(), merged = {};
            let closed = 0, rounds = 7;
            const who = (row) => ({ id: row.id, username: row.username, cc: row.cc });
            for (const m of MODES) {
                for (const g of ['A', 'B']) {
                    const d = await getJSON(`event-results?mode=${m.key}&group=${g}`);
                    if (d.mergedInto && d.mergedInto[g] !== g) { merged[`${m.key}|${g}`] = true; continue; } // merged: its players are in the other group
                    closed = Math.max(closed, d.closed || 0); rounds = d.rounds || rounds;
                    const rows = (d.standings || []).filter((row) => !row.tester); // the owner only tests (2026-12-19)
                    if (rows[0] && rows[0].total > 0) { champions.push({ ...who(rows[0]), mode: m.key, group: g, total: rows[0].total, rank: rows[0].rank || null }); champ.add(String(rows[0].id)); }
                    for (const row of rows) {
                        const maps = row.rounds.reduce((a, r) => a + (r.played != null ? r.played : r.maps.filter(Boolean).length), 0);
                        if (maps) { const x = part.get(row.id) || { ...who(row), maps: 0, modes: [] }; x.maps += maps; x.modes.push(m.key); part.set(row.id, x); }
                        if (row.rounds.length && row.rounds.every((r) => r.maps.length && r.maps.every(Boolean))) { const x = full.get(row.id) || { ...who(row), modes: [] }; x.modes.push(m.key); full.set(row.id, x); }
                    }
                }
            }
            const list = (mp) => [...mp.values()].filter((x) => !champ.has(String(x.id))).sort((a, b) => String(a.username).localeCompare(String(b.username)));
            S.prizes = { closed, rounds, over: closed >= rounds, champions, merged, full: list(full), part: list(part) };
        } catch (err) { S.prizes = null; S.prizesErr = err.message; }
        S.prizesLoading = false;
        if (S.view === 'prize') render();
    }
    function prizeView() {
        if (!S.prizes && !S.prizesLoading) setTimeout(loadPrizes, 0);
        const MODE_LABEL = { standard: 'osu!', taiko: 'Taiko', catch: 'Catch', mania: 'Mania' };
        const P = S.prizes;
        const head = `<div class="ev-ptitle">🎁 ${L('抽獎名單', 'Prizes')}<span>${P ? (P.over ? L('賽季結束：最後名單', 'Season over: final lists') : P.closed ? L(`到已公布的 ${localRound(P.closed - 1)}（${ROUND_CODE[P.closed - 1]}）為止，暫定`, `up to ${ROUND_FULL[P.closed - 1]}, provisional`) : '') : ''}</span></div>`;
        const body = !P ? `<div class="ev-empty">${S.prizesErr ? esc(S.prizesErr) : L('載入中…', 'Loading…')}</div>`
            : !P.closed ? `<div class="ev-empty">${L('第一輪結束、成績公布後才會有名單。名單只看已經公布成績的輪次。', 'The lists appear once round 1 has closed and its results are out. They only count rounds whose results are published.')}</div>`
            : prizeLists(P, MODE_LABEL);
        return `<div class="ev-panel">${head}${P && P.over && P.champions.length ? awardStage(P, MODE_LABEL) : ''}${P && P.over ? drawWheel(P) : isOwner() && !S.sim ? `<div class="ev-dw-testbar"><span>${L('站長：得獎通知會用 osu! 私訊送出。可以先傳一則給自己，確認設定沒問題。', 'Owner: the winners are told by osu! message. Send yourself one first to check the setup.')}</span><button class="ev-mini" data-dwtest>${L('📨 先傳一則測試訊息給自己（osu!）', '📨 Send myself a test osu! message')}</button>${S.notifyMsg ? `<b>${S.notifyMsg}</b>` : ''}</div>` : ''}${body}</div>`;
    }
    /* 🎰 抽獎 (owner 2026-12-14, the wheel, layout A): after the season, the owner spins for 全勤獎 (3) and 參加獎 (1).
       The server picks the winner (netlify/functions/event-draw.js) and keeps the result; the wheel only turns to it.
       Everyone sees the wheel and who was drawn. 🔔 通知得獎者 sends each winner (champions too) an osu! message and,
       if they used /link, a Discord DM. In the simulation all of this stays in the page. */
    const DRAW_NEED = { full: 3, part: 1 };
    const WHEEL_COL = ['#f472b6', '#a78bfa', '#60a5fa', '#34d399', '#fbbf24', '#fb923c', '#f87171', '#2dd4bf', '#c084fc', '#facc15'];
    async function loadDraw() {
        if (S.drawLoading) return;
        S.drawLoading = true;
        try { S.draw = S.sim ? (S.simDraw ||= { full: [], part: [], notified: null }) : await getJSON('event-draw'); } catch { S.draw = { full: [], part: [], notified: null }; }
        if (S.sim && S.prizes) S.draw = S.simDraw = drawAuto(S.prizes, S.draw);
        S.drawSeen = new Set([...S.draw.full, ...S.draw.part].map((x) => String(x.id)));
        S.drawLoading = false;
        if (S.view === 'prize') render();
        drawWatch();
    }
    /* Everyone with the Prizes tab open sees the owner's spin (owner 2026-12-14): every 3 s the page asks for the draw;
       a winner it has not seen yet turns its wheel too, timed from when the owner pressed (the server's clock), so the
       winner shows up at about the same moment everywhere. Stops when the draws are done or the tab is left. */
    function drawDone() {
        const P = S.prizes, D = S.draw;
        return !!(P && D && D.full.length >= Math.min(DRAW_NEED.full, (P.full || []).length) && D.part.length >= Math.min(DRAW_NEED.part, (P.part || []).length));
    }
    function drawWatch() {
        clearTimeout(S.drawTimer); S.drawTimer = null;
        if (S.sim || S.view !== 'prize' || !S.prizes || !S.prizes.over || !S.draw || drawDone()) return;
        S.drawTimer = setTimeout(async () => {
            S.drawTimer = null;
            if (S.view !== 'prize' || S.sim) return;
            if (!document.hidden && !S.spinning) {
                try {
                    const d = await getJSON('event-draw');
                    const fresh = ['full', 'part'].flatMap((k) => d[k].filter((x) => !S.drawSeen.has(String(x.id))).map((x) => ({ k, x })));
                    if (fresh.length && !S.spinning) {
                        const { k, x } = fresh[0];
                        const names = wheelNames(S.prizes, k);
                        S.drawSeen.add(String(x.id));
                        S.drawKind = k;
                        const left = Math.max(2500, 5700 - Math.max(0, (d.now || Date.now()) - (x.at || 0)));
                        await spinTo(names, x, left, () => { S.draw = { ...S.draw, [k]: d[k].filter((y) => S.drawSeen.has(String(y.id))) }; });
                        if (fresh.length > 1) S.draw = { ...S.draw, full: d.full, part: d.part };
                        fresh.forEach((f) => S.drawSeen.add(String(f.x.id)));
                    } else if (d.notified) S.draw = { ...S.draw, notified: d.notified };
                } catch { /* try again next time */ }
            }
            drawWatch();
        }, 3000);
    }
    async function drawApi(body) {
        if (S.sim) {
            const D = S.simDraw ||= { full: [], part: [], notified: null };
            if (body.notify) { D.notified = { at: Date.now() }; return { results: [], sim: true }; }
            const taken = new Set([...D.full, ...D.part].map((x) => String(x.id)));
            const pool = (S.prizes[body.kind] || []).filter((x) => !taken.has(String(x.id)));
            if (!pool.length) throw new Error(L('名單裡沒有可以抽的人了', 'Nobody left to draw'));
            const w = pool[Math.floor(Math.random() * pool.length)];
            D[body.kind].push({ id: w.id, username: w.username, cc: w.cc, at: Date.now() });
            S.simDraw = drawAuto(S.prizes, D);
            return { winner: w, ...S.simDraw };
        }
        const u = authed();
        return getJSON('event-draw', { method: 'POST', headers: { Authorization: `Bearer ${u && u.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    }
    /* No draw when a list is no longer than its prizes (owner 2026-12-14; the server does the same in event-draw.js) */
    function drawAuto(P, D) {
        const full = D.full.length ? D.full : (P.full || []).length <= DRAW_NEED.full ? (P.full || []).map((x) => ({ ...x, auto: true })) : [];
        const taken = new Set(full.map((x) => String(x.id)));
        const left = (P.part || []).filter((x) => !taken.has(String(x.id)));
        const part = D.part.length ? D.part : full.length >= Math.min(DRAW_NEED.full, (P.full || []).length) && left.length <= DRAW_NEED.part ? left.map((x) => ({ ...x, auto: true })) : [];
        return { ...D, full, part };
    }
    function wheelNames(P, kind) {
        const D = S.draw || { full: [], part: [] };
        const taken = new Set([...D.full, ...D.part].map((x) => String(x.id)));
        return (P[kind] || []).filter((x) => !taken.has(String(x.id)));
    }
    function wheelSvg(names) {
        const N = names.length, R = 200;
        if (!N) return '';
        if (N === 1) return `<circle cx="200" cy="200" r="200" fill="${WHEEL_COL[0]}"/><text x="200" y="110" fill="#1a1016" font-size="16" font-weight="800" text-anchor="middle">${esc(names[0].username)}</text>`;
        const fs = N > 40 ? 8 : N > 24 ? 10 : N > 14 ? 12 : 15, max = N > 24 ? 10 : 14;
        return names.map((x, i) => {
            const a0 = (i / N) * 2 * Math.PI - Math.PI / 2, a1 = ((i + 1) / N) * 2 * Math.PI - Math.PI / 2, m = (a0 + a1) / 2;
            const tx = R + R * 0.62 * Math.cos(m), ty = R + R * 0.62 * Math.sin(m);
            const name = x.username.length > max ? x.username.slice(0, max - 1) + '…' : x.username;
            return `<path d="M${R},${R} L${R + R * Math.cos(a0)},${R + R * Math.sin(a0)} A${R},${R} 0 0 1 ${R + R * Math.cos(a1)},${R + R * Math.sin(a1)} Z" fill="${WHEEL_COL[i % WHEEL_COL.length]}" stroke="#1c1820" stroke-width="${N > 40 ? 1 : 2}"/>`
                + `<text x="${tx}" y="${ty}" fill="#1a1016" font-size="${fs}" font-weight="800" text-anchor="middle" dominant-baseline="middle" transform="rotate(${(m * 180) / Math.PI} ${tx} ${ty})">${esc(name)}</text>`;
        }).join('');
    }
    function drawWheel(P) {
        if (!S.draw && !S.drawLoading) setTimeout(loadDraw, 0);
        else if (S.draw && !S.drawTimer && !S.spinning) setTimeout(drawWatch, 0);
        const D = S.draw || { full: [], part: [] };
        const kind = S.drawKind || 'full';
        const names = S.wheelNames || wheelNames(P, kind);
        const won = D[kind] || [];
        const auto = won.some((x) => x.auto);
        const owner = isOwner() || !!S.sim;
        const doneAll = D.full.length >= Math.min(DRAW_NEED.full, (P.full || []).length) && D.part.length >= Math.min(DRAW_NEED.part, (P.part || []).length + D.part.length);
        const btn = won.length >= DRAW_NEED[kind] ? L('抽完了', 'Done') : !names.length ? L('沒有人可以抽', 'Nobody to draw') : won.length ? L('抽下一位', 'Draw the next one') : L('開始抽獎', 'Start the draw');
        const winners = won.map((x, i) => `<div class="ev-dw-win">${flag(x.cc)}<a href="https://osu.ppy.sh/users/${esc(x.id)}" target="_blank" rel="noopener"><b>${esc(x.username)}</b></a><small>${x.auto ? L('直接得獎', 'wins') : L(`第 ${i + 1} 位`, `#${i + 1}`)}</small></div>`).join('');
        return `<div class="ev-dw">
          <div class="ev-dw-head"><b>🎰 ${L('抽獎', 'Prize draw')}</b>
            <div class="ev-dw-seg"><button data-dwk="full" class="${kind === 'full' ? 'on' : ''}">📅 ${L('全勤獎 · 抽 3 位', 'Full attendance · 3')}</button><button data-dwk="part" class="${kind === 'part' ? 'on' : ''}">🎟 ${L('參加獎 · 抽 1 位', 'Taking part · 1')}</button></div>
            <span class="ev-dw-sub">${auto ? '' : L(`已抽 ${won.length} / ${DRAW_NEED[kind]}`, `${won.length} / ${DRAW_NEED[kind]} drawn`)}</span></div>
          <div class="ev-dw-body">
            <div class="ev-dw-stage">${auto ? `<div class="ev-dw-auto">🎉 ${L(`名單只有 ${won.length} 人，不超過名額（${DRAW_NEED[kind]} 位），不用抽：名單上的人全部得獎`, `Only ${won.length} on the list, no more than the ${DRAW_NEED[kind]} prize(s): no draw, everyone on it wins`)}</div>` : names.length ? `<div class="ev-dw-wheel"><div class="ev-dw-ptr"></div><svg viewBox="0 0 400 400" id="ev-dw-svg" style="transform:rotate(${S.wheelRot || 0}deg)">${wheelSvg(names)}</svg><div class="ev-dw-hub">🎆</div></div>` : `<div class="ev-empty">${L('名單裡沒有可以抽的人', 'Nobody on this list to draw')}</div>`}
              ${owner && !auto ? `<button class="ev-dw-go" data-dwgo ${S.spinning || won.length >= DRAW_NEED[kind] || !names.length ? 'disabled' : ''}>${btn}</button>` : ''}</div>
            <div class="ev-dw-side"><div class="ev-small">${auto ? '' : L(`名單 ${names.length} 人（冠軍不參加全勤獎和參加獎；已經抽中的人也不在裡面，一人最多一個獎）`, `${names.length} on the list (champions are not in the full attendance or taking-part draws; those already drawn are left out too: one prize each)`)}</div>
              <div class="ev-dw-h">🎉 ${L('得獎', 'Winners')}</div><div class="ev-dw-wins">${winners || `<span class="dim">${L('還沒抽', 'Not drawn yet')}</span>`}</div>
              ${owner ? `<button class="ev-dw-send" data-dwsend ${S.notifying ? 'disabled' : ''}>🔔 ${L('通知得獎者', 'Tell the winners')}<small>${D.notified ? L('已通知過；再按只會通知還沒收到的人', 'Sent before; again only reaches those not told yet') : doneAll ? L('冠軍和抽中的人：osu! 私訊，有 /link 的也送 Discord 私訊', 'Champions and the drawn: an osu! message, and a Discord DM if they used /link') : L('兩個獎都抽完再通知', 'Finish both draws first')}</small></button>${S.notifyMsg ? `<div class="ev-small">${S.notifyMsg}</div>` : ''}${S.sim ? '' : `<button class="ev-mini" data-dwtest>${L('📨 先傳一則測試訊息給自己（osu!）', '📨 Send myself a test osu! message')}</button>`}` : ''}</div>
          </div><div class="ev-dw-conf" id="ev-dw-conf"></div></div>`;
    }
    async function spinDraw() {
        const P = S.prizes, kind = S.drawKind || 'full';
        if (!P || S.spinning) return;
        const names = wheelNames(P, kind);
        S.spinning = true; S.wheelNames = names; render();
        let r;
        try { r = await drawApi({ kind }); } catch (err) { S.spinning = false; S.wheelNames = null; S.notifyMsg = esc(err.message); render(); return; }
        if (S.drawSeen) S.drawSeen.add(String(r.winner.id));
        await spinTo(names, r.winner, 5700, () => { S.draw = S.sim ? S.simDraw : drawAuto(S.prizes, { full: r.full, part: r.part, notified: S.draw && S.draw.notified }); });
    }
    // turn the wheel (names as they were before this draw) to the winner in about ms, then show them with confetti
    async function spinTo(names, winner, ms, after) {
        S.spinning = true; S.wheelNames = names;
        if (S.view === 'prize') render();
        let i = names.findIndex((x) => String(x.id) === String(winner.id));
        if (i < 0) i = 0;
        const N = names.length || 1, seg = 360 / N;
        const target = 360 - (i + 0.5) * seg + (Math.random() - 0.5) * seg * 0.6;
        S.wheelRot = (S.wheelRot || 0) + 360 * Math.max(3, Math.round(ms / 950)) + (((target - ((S.wheelRot || 0) % 360)) % 360) + 360) % 360;
        const svg = document.getElementById('ev-dw-svg');
        if (svg) { svg.offsetWidth; svg.style.transition = `transform ${((ms - 200) / 1000).toFixed(2)}s cubic-bezier(.12,.6,.12,1)`; svg.style.transform = `rotate(${S.wheelRot}deg)`; }
        await new Promise((ok) => setTimeout(ok, svg ? ms : 0));
        after();
        S.spinning = false; S.wheelNames = null; S.wheelRot = 0;
        S.notifyMsg = `🎉 <b>${esc(winner.username)}</b>`;
        if (S.view !== 'prize') return;
        render();
        const c = document.getElementById('ev-dw-conf');
        if (c) c.innerHTML = Array.from({ length: 40 }, (_, k) => `<i style="left:${(k * 41) % 100}%;background:${WHEEL_COL[k % WHEEL_COL.length]};animation-delay:${((k * 0.13) % 0.6).toFixed(2)}s"></i>`).join('');
    }
    async function notifyWinners() {
        if (S.notifying) return;
        S.notifying = true; S.notifyMsg = L('傳送中…（每則間隔約 1 秒）', 'Sending… (about one a second)'); render();
        try {
            const r = await drawApi({ notify: true });
            if (r.sim) S.notifyMsg = L('模擬：不會真的傳送', 'Simulation: nothing is sent');
            else {
                const ok = r.results.filter((x) => x.osu).length, dc = r.results.filter((x) => x.discord).length;
                S.notifyMsg = L(`osu! 私訊 ${ok} / ${r.results.length} 位，Discord 私訊 ${dc} 位`, `osu! messages ${ok} / ${r.results.length}, Discord DMs ${dc}`)
                    + (r.already ? L(`（${r.already} 位之前已通知）`, ` (${r.already} told before)`) : '')
                    + (r.osuError ? `<br>⚠ osu!: ${esc(r.osuError)}` : '')
                    + r.results.filter((x) => !x.osu).map((x) => `<br>✗ ${esc(x.username)}`).join('');
            }
            S.draw = { ...(S.draw || {}), notified: { at: Date.now() } };
        } catch (err) { S.notifyMsg = esc(err.message); }
        S.notifying = false; render();
    }
    /* 🏆 頒獎 (owner 2026-12-13, layout B): after the Grand Finals, one mode at a time on a stage, the higher group's
       champion on the left and the lower group's on the right: osu! avatar, flag, osu! rank when they signed up
       (the rank their group came from) and the season total. */
    function awardStage(P, MODE_LABEL) {
        const COLOR = { standard: '#f472b6', taiko: '#fb923c', catch: '#4ade80', mania: '#a78bfa' };
        const modes = MODES.filter((m) => P.champions.some((c) => c.mode === m.key));
        if (!modes.some((m) => m.key === S.awardMode)) S.awardMode = modes[0].key;
        const mk = S.awardMode;
        const GL = (g) => (mk === 'taiko' || mk === 'catch' ? (g === 'A' ? '1–3' : '4–7') : g === 'A' ? '1–4' : '5–7') + L(' 位數', ' digit');
        // a group too small to play alone joined the other one: one champion, one trophy, in the middle
        const one = ['A', 'B'].find((g) => P.merged[`${mk}|${g}`] && !P.champions.some((x) => x.mode === mk && x.group === g));
        const side = (g) => {
            const c = P.champions.find((x) => x.mode === mk && x.group === g);
            if (!c) return `<div class="ev-aw-side empty"><div class="ev-aw-none">${P.merged[`${mk}|${g}`] ? L('這組人數不足，跟另一組一起比', 'This group was too small and played with the other one') : L('這組沒有人得分', 'Nobody scored in this group')}</div></div>`;
            return `<div class="ev-aw-side"><div class="ev-aw-spot"></div><div class="ev-aw-row">
              <div class="ev-aw-tro" data-mode="${mk}" data-name="${esc(c.username)}" data-sub="${esc(L('冠軍・Season 1', 'Champion · Season 1'))}" title="${esc(L('拖曳可以轉動獎盃', 'Drag to turn the trophy'))}"><span class="ev-aw-crown">🏆</span></div>
              <div class="ev-aw-who">
              <a class="ev-aw-av" href="https://osu.ppy.sh/users/${esc(c.id)}" target="_blank" rel="noopener"><img src="https://a.ppy.sh/${esc(c.id)}" alt="" onerror="this.style.visibility='hidden'"></a>
              <div class="ev-aw-name">${esc(c.username)}</div>
              <div class="ev-aw-info">${flag(c.cc)}<span>${esc(c.cc || '')}</span>${c.rank ? `<span class="ev-aw-rank" title="${esc(L('報名時的 osu! 排名', 'osu! rank when they signed up'))}">#${fmt(c.rank)}</span>` : ''}</div>
              <div class="ev-aw-score">${L('活動總分', 'Season total')} <b>${fmt(c.total)}</b></div></div></div>
              <div class="ev-aw-ped">1<small>${MODE_LABEL[mk] || mk} · ${one ? L('兩組合併', 'both groups together') : GL(g)}</small></div></div>`;
        };
        const conf = Array.from({ length: 36 }, (_, i) => `<i style="left:${(i * 37) % 100}%;background:${['#f7d774', COLOR[mk], '#fff', '#7dd3fc'][i % 4]};animation-duration:${3 + (i % 5)}s;animation-delay:-${((i * 0.37) % 4).toFixed(2)}s"></i>`).join('');
        return `<div class="ev-aw">
          <div class="ev-aw-head"><b>🏆 ${L('Season 1 冠軍', 'Season 1 champions')}</b><div class="ev-aw-tabs">${modes.map((m) => `<button data-awm="${m.key}" class="${m.key === mk ? 'on' : ''}" style="--m:${COLOR[m.key]}">${esc(MODE_LABEL[m.key] || m.key)}</button>`).join('')}</div></div>
          <div class="ev-aw-stage${one ? ' one' : ''}" style="--m:${COLOR[mk]}66"><div class="ev-aw-conf">${conf}</div>${one ? side(one === 'A' ? 'B' : 'A') : side('A') + side('B')}</div>
        </div>`;
    }
    function prizeLists(P, MODE_LABEL) {
        if (!P) return `<div class="ev-empty">${L('下一次算分後才會有名單', 'The lists appear after the next scoring run')}</div>`;
        const GL = (mode, g) => (mode === 'taiko' || mode === 'catch' ? (g === 'A' ? '1–3' : '4–7') : g === 'A' ? '1–4' : '5–7') + L(' 位數', ' digit');
        const who = (x) => `${flag(x.cc)} <a href="https://osu.ppy.sh/users/${esc(x.id)}" target="_blank" rel="noopener"><b>${esc(x.username)}</b></a>`;
        const modes = (x) => `<span class="dim">${x.modes.map((m) => MODE_LABEL[m] || m).join('・')}</span>`;
        const col = (title, note, items, line, key) => `<div class="ev-pz"><div class="ev-pzh"><b>${title}</b> <span class="ev-count">${items.length}</span>${key && items.length && isOwner() ? `<button class="ev-mini" data-rvcopy="${key}">${L('複製名單', 'Copy list')}</button>` : ''}</div>
            <div class="ev-small">${note}</div><div class="ev-pzlist">${items.length ? items.map((x) => `<div>${line(x)}</div>`).join('') : `<div class="dim">${L('目前沒有', 'Nobody yet')}</div>`}</div></div>`;
        const so = P.over ? '' : L('（暫定）', ' (provisional)');
        return `<div class="ev-pzwrap">
          ${col(L('🏆 冠軍', '🏆 Champions') + (P.over ? '' : L('（目前總分第 1 名，暫定）', ' (leading now, provisional)')), L('每個模式每一組的總分第 1 名。冠軍不參加全勤獎和參加獎的抽籤，把機會留給其他人', 'First by total in each group of each mode. Champions are left out of both draws: the chances go to everyone else'), P.champions, (x) => `<span class="c1">${who(x)}</span><span class="c2 dim">${MODE_LABEL[x.mode] || x.mode} ${GL(x.mode, x.group)}</span><span class="c3 dim">${fmt(x.total)}</span>`)}
          ${col(L('📅 全勤獎', '📅 Full attendance') + so, L('至少一個模式，每一輪的每張圖都有計分的成績 · 抽 3 位', 'Every map of every round in at least one mode · 3 drawn'), P.full, (x) => `<span class="c1">${who(x)}</span><span class="c2">${modes(x)}</span>`, 'full')}
          ${col(L('🎟 參加獎', '🎟 Taking part'), L('至少有一張圖有計分的成績 · 抽 1 位', 'At least one counted score · 1 drawn'), P.part, (x) => `<span class="c1">${who(x)}</span><span class="c2">${modes(x)}</span><span class="c3 dim">${x.maps} ${L('張', x.maps === 1 ? 'map' : 'maps')}</span>`, 'part')}
        </div><div class="ev-small" style="padding:0 14px 10px">${L('名單只看已經公布成績的輪次，每公布一輪就跟著更新；冠軍會隨著總分變動，總決賽結束後才確定。作廢的重播不算、取消資格的玩家不在名單裡。全勤獎和參加獎在總決賽結束後公開抽籤。拿到冠軍的玩家已經有獎了，所以不在這兩份名單裡，請把其他得獎的機會留給其他人。', 'The lists count only rounds whose results are out, and update as each round is published. Champions change as totals add up and are final after the Grand Finals. Rejected replays do not count; disqualified players are left out. Full attendance and taking part are drawn in public after the Grand Finals. Champions already have a prize, so they are not in these two lists: the other chances go to everyone else.')}</div>`;
    }

    // the desktop app's download (GitHub Releases of this repo; the newest release's installer). APP_OUT turns the
    // link on once v0.1.0 is published (owner approves each release); before that the page says "coming soon".
    const APP_OUT = true;
    const APP_URL = 'https://github.com/hanabirn/osu-collection-hanabi/releases/latest/download/Hanabi-Setup.exe';

    /* ---------- rules ---------- */
    function infoView() {
        const d = S.data;
        const rows = ROUND_ZH.map((_, i) => {
            const r = i + 1;
            const std = (r === 1 ? ['NM', 'NM', 'HD', 'HR', 'DT'] : ['NM', 'HD', 'HR', 'DT', 'FM']).map((x) => `<span class="ev-slot ${x}">${x}</span>`).join('');
            const mn = ['RC', 'RC', 'LN', 'HB', 'SV'].map((x) => `<span class="ev-slot ${x}">${x}</span>`).join('');
            const pub = r < 7 ? `${day(roundStart(r + 1))} 00:00 ${L('（下一輪開始時）', '(when the next round opens)')}` : `${day(roundEnd(r) + 1)} 00:00 ${L('（公布最後名次）', '(final standings)')}`;
            return `<tr class="${r === d.now ? 'now' : ''}"><td>${localRound(i) ? `${localRound(i)} <span style="color:var(--text-faint);font-weight:400">${ROUND_FULL[i]}</span>` : ROUND_FULL[i]}</td><td>${day(roundStart(r))} 00:00</td><td>${day(roundEnd(r))} 23:59</td><td>${std}</td><td>${mn}</td><td>${pub}</td></tr>`;
        }).join('');
        const T = info();
        loadRanks();
        const sub = d.test ? 'rules' : S.infoSub; // two sub-tabs (owner 2026-12-11): 流程・規則・獎品 | 賽程・圖池 (the test round has no schedule)
        return `<div style="display:flex;flex-direction:column;gap:14px">
          ${signupBlock()}
          <div class="ev-info-head"><h2>📖 ${L('活動說明', 'How it works')}</h2><span style="color:var(--text-faint);font-size:13px">${T.sub}</span>
            <button type="button" class="ev-joinsrv" data-joinsrv>💬 ${L('加入 Discord 伺服器（不加入也能參加）', 'Join the Discord server (optional)')}</button>
            ${d.test ? '' : `<div class="ev-subtabs">${[['rules', `🗓️ ${L('流程・規則・獎品', 'Steps · Rules · Prizes')}`], ['sched', `📅 ${L('賽程・圖池怎麼來的', 'Schedule · Where the maps come from')}`]].map(([k, t]) => `<button type="button" data-infosub="${k}" class="${sub === k ? 'on' : ''}">${t}</button>`).join('')}</div>`}</div>
          ${sub === 'rules' ? `<div class="ev-cols ev-cols3">${infoCols(T).filter((_, i) => i !== 2).join('')}</div>` : ''}
          ${sub !== 'sched' ? '' : `<div class="ev-panel ev-sched"><div class="ev-ptitle">🗓️ ${L('賽程和圖池組成', 'Schedule and pool make-up')}<span>${tbd() ? L('日期都是暫定（開始日期投票中）· ', 'Dates are not final (the start day is being voted on) · ') : ''}${L('時間都是 UTC · 台灣時間要加 8 小時', 'All times are UTC')}</span></div>
            <div style="padding:0 6px 8px;overflow-x:auto"><table><tr><th>${L('輪次', 'Round')}</th><th>${L('開放', 'Opens')}</th><th>${L('截止', 'Closes')}</th><th>osu!・Taiko・Catch</th><th>Mania 4K</th><th>${L('成績公布', 'Results')}</th></tr>${rows}</table></div>
            <div class="ev-poolsrc">${T.poolsrc}</div></div>`}
        </div>`;
    }

    // the four rule columns (流程, 規則, 計分, 獎品), placeholders filled in
    function infoCols(T) {
        const app = APP_OUT ? L(`（Windows，<a href="${APP_URL}">免費下載</a>）`, ` (Windows, <a href="${APP_URL}">free download</a>)`) : L('（即將推出）', ' (coming soon)');
        const html = T.cols.split('{START}').join(startDay()).split('{SIGNUP_END}').join(day(signupEnd())).split('{APP_ZH}').join(app).split('{APP_EN}').join(app).split('{APP}').join(app)
            .split('{MULT}').join(T.mult ? MULT_TABLE(T.mult) : '');
        return html.split('<div class="ev-col">').filter((x) => x.trim()).map((x) => '<div class="ev-col">' + x);
    }

    // 🧮 計分方式 (owner 2026-12-11: the rules page was too long): the scoring column, why it differs from the game, examples
    function scoreView() {
        const T = info();
        return `<div style="display:flex;flex-direction:column;gap:14px">
          <div class="ev-info-head"><h2>🧮 ${L('計分方式', 'How scoring works')}</h2><span style="color:var(--text-faint);font-size:13px">${L('排名和獎品只看活動分數，不是遊戲裡的分數', 'Rankings and prizes use the event score, not your in-game score')}</span></div>
          <div class="ev-scoretop">${infoCols(T)[2]}<div class="ev-why ev-why2" id="ev-why">${T.why}</div></div>
          ${examplesBlock()}
        </div>`;
    }

    /* Worked examples: the owner's own test-round plays (stable, ScoreV2 + NF; owner asked 2026-12-11), one per
       mode. Parts: combo part (out of 700,000; mania 150,000), accuracy part (out of 300,000; mania 850,000), times the mod multiplier. */
    function examplesBlock() {
        const X = [
            ['osu!', 'NM', 'Kakushigoto [Insane]', '', 88.21, 221826, 85604, '1.00', 307430, 294163,
                ['活動照 ScoreV2 算，跟遊戲很接近', 'The event follows ScoreV2, so it is close to the game']],
            ['Taiko', 'HR', "Dragons [MM's Taiko]", '', 90.19, 154890, 517172, '1.10', 739268, 728711,
                ['Taiko 照 osu!lazer 的算法（準確率 75%＋combo 25%），跟遊戲很接近', 'Taiko follows osu!lazer&#39;s scoring (75% accuracy + 25% combo), so it is close to the game']],
            ['Catch', 'DT', 'Million of Bravery [Platter]', '', 99.33, 776817, 142228, '1.20', 1102855, 929446,
                ['Catch 照 osu!lazer 的算法（這裡的準確率分是小水滴分）；活動的 DT 是 ×1.20，遊戲沒有加成，所以超過 100 萬', 'Catch follows osu!lazer&#39;s scoring (its accuracy part is the droplet part); the event gives DT ×1.20 and the game gives nothing, so it goes past a million']],
            ['Mania', 'LN', 'FREE [[4K] Euphoric [edit]]', '', 99.35, 146316, 828024, '1.00', 974339, 974404,
                ['Mania 照 osu!lazer 的算法（準確率 85%＋combo 15%），所以跟遊戲幾乎一樣', 'Mania follows osu!lazer&#39;s scoring (85% accuracy + 15% combo), so it is almost the same as the game']],
        ];
        const rows = X.map(([mode, slot, map, , acc, cp, ap, mult, ev, game, why]) => `<tr><td><b>${mode}</b> <span class="ev-slot ${slot}">${slot}</span> ${esc(map)}</td>
            <td class="num">${acc.toFixed(2)}%</td><td class="num">${fmt(cp)}</td><td class="num">${fmt(ap)}</td><td class="num">×${mult}</td>
            <td class="num"><b>${fmt(ev)}</b></td><td class="num dim">${fmt(game)}</td><td class="dim">${L(why[0], why[1])}</td></tr>`).join('');
        return `<div class="ev-panel ev-ex"><div class="ev-ptitle">🧮 ${L('實際例子：站長在測試回合打的成績', 'Real examples: the owner&#39;s own test-round plays')}<span>${L('osu!stable，ScoreV2 + NF', 'osu!stable, ScoreV2 + NF')}</span></div>
          <div class="ev-small" style="padding:0 14px 6px">${L('活動分數 =（combo 分 + 準確率分）× mod 倍率。網站重新判定出來的 300／100／miss 數跟遊戲<b>完全一樣</b>，只是換成分數的公式不同，所以兩個數字不一樣是正常的。', 'Event score = (combo part + accuracy part) × mod multiplier. The site&#39;s 300 / 100 / miss counts are <b>the same</b> as the game&#39;s; only the formula that turns them into a score differs, so the two numbers differ, and that&#39;s expected.')}</div>
          <div style="overflow-x:auto;padding:0 6px 8px"><table class="ev-extable"><tr><th>${L('模式・格・圖', 'Mode · slot · map')}</th><th>${L('準確率', 'Accuracy')}</th><th>${L('combo 分', 'Combo part')}</th><th>${L('準確率分', 'Accuracy part')}</th><th>${L('mod 倍率', 'Mods')}</th><th>${L('活動分數', 'Event score')}</th><th>${L('遊戲裡的分數', 'In-game score')}</th><th>${L('為什麼不一樣', 'Why they differ')}</th></tr>${rows}</table></div>
          <div class="ev-small" style="padding:0 14px 10px">${L('osu!：70 萬 combo＋30 萬準確率，照 ScoreV2（準確率用 10 次方；越早斷、斷越多次，combo 分掉得越多）。Taiko、Catch、Mania 照 osu!lazer 的算法，跟 stable 開 ScoreV2 幾乎一樣：Taiko 是 25 萬 combo＋75 萬 × 準確率的 3.6 次方；Catch 主要看 combo，另一部分看小水滴接到幾成（上表 Catch 的「準確率分」就是這部分）；Mania 是 15 萬 combo＋85 萬 × 準確率的（2＋2×準確率）次方。', 'osu!: 700,000 for combo + 300,000 for accuracy, as ScoreV2 (accuracy to the 10th power; the earlier and more often you break, the more combo part you lose). Taiko, Catch and Mania follow osu!lazer, almost the same as stable with ScoreV2: Taiko is 250,000 for combo + 750,000 × accuracy to the 3.6th power; Catch is mostly combo, plus a part for the share of droplets you catch (the Catch row&#39;s accuracy part above); Mania is 150,000 for combo + 850,000 × accuracy to the power (2 + 2 × accuracy).')}</div></div>`;
    }

    const info = () => (zh() ? INFO_ZH : (dict() && dict().info) || INFO_EN);
    const MULT_TABLE = (rows) => `<table>${rows.map(([a, b]) => `<tr><td>${a}</td><td>×${b}</td></tr>`).join('')}</table>`;
    const INFO_ZH = {
        sub: 'osu!、Taiko、Catch、Mania 四個模式各自比，可以同時報名好幾個模式',
        cols: `<div class="ev-col"><h3>🗓️ 流程</h3><ol>
            <li><b>報名</b>：用 osu! 帳號登入，選要參加的模式。照報名當下那個模式的<b>官方 osu! 排名</b>分組（Akatsuki、Mamestagram 的排名不算）：osu!／Mania 是 1–4 位數、5–7 位數；Taiko／Catch 是 1–3 位數、4–7 位數（網站會自動查；查不到排名的話分到 5–7 位數組（Taiko／Catch 是 4–7 位數組），報名時會先告訴你）。<b>報名到第一輪結束（{SIGNUP_END} 23:59 UTC）為止</b>，之後不能再報名；晚報名的人照報名當下的排名分組，錯過的輪次算 0 分。活動開始時如果某一組報名不到 3 人，這一組的玩家整場改打另一組的圖池、跟另一組一起排名（之後才報名的人也一樣）。分組在活動開始時就定好：之後報名湊滿 3 人也不會自動分回兩組，但站長可以視情況讓這一組改回打自己的圖池、自己排名（第一季的 Taiko 1–3 位數組就是這樣）。</li>
            <li><b>不用加入 Discord 伺服器</b>：在網站報名就能參加，交成績也可以全部在網站或 App 完成。</li>
            <li><b>7 輪</b>：熱身輪（Warmup）→ 32 強（RO32）→ 16 強（RO16）→ 8 強（QF）→ 4 強（SF）→ 決賽（F）→ 總決賽（GF）。名字代表難度一輪比一輪高，圖從真實比賽同一輪的圖池抽；不淘汰，每個人 7 輪都能打。</li>
            <li><b>每輪 3 天</b>：第一天 00:00（UTC）開放，第三天 23:59（UTC）截止，下一輪接著開始。</li>
            <li><b>打圖、交成績</b>：下載<b>你這一組</b>本輪的 5 張圖，打完交重播檔（.osr）。三種交法，算分完全一樣：<br>・<b>網站</b>：拖進活動頁「本輪圖池」的交成績框<br>・<b>Hanabi 桌面 App</b>{APP_ZH}：打完自動交<br>・<b>Discord</b>：在伺服器打 <code>/submit</code> 附上重播檔，結果會私訊給你<br>截止前可以一直刷新成績，只算每張最好的一次。</li>
            <li><b>公布</b>：這一輪大家的成績在下一輪開始時一起公布，之前只看得到自己的。</li>
            <li><b>結束</b>：總決賽截止後公布最後名次、頒發獎品。</li></ol></div>
          <div class="ev-col"><h3>📋 規則</h3><ul>
            <li><b>osu!stable</b>（私服也一樣）：一定要開 <b>ScoreV2</b>。</li>
            <li><b>osu!lazer</b>：本身就是 V2 算分，不用另外開；建議開 <b>Classic（CL）</b>，判定會跟網站算的更接近；DT 用預設速度，mod 設定都不能改。</li>
            <li><b>每格的 mod</b>：NM 不開 mod；HD／HR／DT 開那一個；FM 自己選 HD、HR、HDHR、FL、EZ、EZFL 其中一種，不能不開。<b>Catch</b> 的 HR、DT 格可以另外加開 HD 輔助。</li>
            <li><b>Mania</b>：只有 4K。每張都可以自己加 MR（鏡像）、FI（Fade In）、FL、HD，加了不會多分；不能開 HR、DT。</li>
            <li><b>NF 可開可不開</b>：開了分數一樣（倍率 1.00），只是怕你中途死掉，那局就沒有重播檔能交。</li>
            <li>成績要在那一輪的時間內打的（看重播檔裡的時間）。</li>
            <li>只算<b>你這一組、這一輪</b>的圖：打到另一組的圖池不會算分。</li>
            <li>只能交自己打的重播：重播檔上的玩家名稱要跟你報名的 osu! 帳號一樣。活動期間請不要改 osu! 名字，改名前打的重播會對不上。</li>
            <li>在私服 <b>Akatsuki</b>、<b>Mamestagram</b> 打的重播也能交，規則和計分都一樣；報名和分組還是看官方 osu! 排名。私服上的名字和 osu! 不同的話，先在報名區綁定私服帳號（在私服個人頁放驗證碼）。</li>
            <li>一個人一個 osu! 帳號，不能代打、不能用外掛或改過的程式。違反的人取消資格和獎品；站長可以請得獎的玩家提供遊玩錄影，發獎前也會確認帳號沒有被 osu! 官方封鎖。</li>
            <li>重播檔站長都會檢查，有問題的成績不算，嚴重的取消資格。</li></ul></div>
          <div class="ev-col"><h3>🧮 計分</h3>
            <div><b>活動分數</b>是網站讀你的重播檔、用活動統一的公式重新算出來的分數，<b>不是你遊戲裡（本機）的分數</b>。排名、獎品都只看活動分數。</div>
            <ul style="margin-top:8px">
              <li><b>每張圖</b>：滿分 100 萬，再乘 mod 倍率。osu! 是 70 萬 combo + 30 萬準確率，照 ScoreV2（準確率¹⁰）。<b>Taiko、Catch、Mania</b> 照 osu!lazer 的算法（跟 stable 開 ScoreV2 幾乎一樣）：Taiko 25 萬 combo + 75 萬準確率；Catch 主要看 combo，小水滴另外算；Mania 15 萬 combo + 85 萬準確率，主要看準確率（MAX 的比例）。</li>
              <li><b>不算分的部分</b>：osu! 的 spinner 跟一般物件一樣算一次判定（照轉的圈數），但多轉的加分不算；Taiko 的連打（黃條）和轉鼓、Catch 的香蕉都完全不算分，也不影響準確率和 combo。stable、lazer、私服都一樣。（stable 開 ScoreV2 時，遊戲會把每個連打和轉鼓多算成一個 300／100／miss，所以結算畫面的準確率會跟活動差一點點；lazer 和沒開 V2 的 stable 本來就不算。活動統一只算音符，三種玩家同一個標準。）</li>
              <li><b>每一輪</b> = 5 張圖的活動分數加起來；<b>總分</b> = 7 輪 35 張全部加起來。沒交的圖是 0 分。</li>
              <li>總分一樣時加打一張 TB。</li></ul>
            ${MULT_TABLE([['NF', '1.00'], ['HD', '1.06'], ['HR', '1.10'], ['DT', '1.20'], ['FL', '1.12'], ['EZ（只有 FM）osu!', '1.75'], ['EZ（只有 FM）Taiko／Catch', '0.50'], ['Mania 的 MR／FI／FL／HD', '1.00'], ['Catch 的 HD（跟 HR／DT 一起開時）', '1.00']])}
            <div class="ev-small">兩個 mod 一起開就相乘，例如 HDHR ×1.166、EZFL ×1.96（Taiko／Catch 的 EZFL 是 ×0.56；Catch 的 HDHR 只算 HR ×1.10）。Taiko、Catch 開 EZ 只會變簡單，所以倍率比不開 mod 還低。</div></div>
          <div class="ev-col"><h3>🏆 獎品</h3><ul>
            <li><b>冠軍獎</b>：osu!、Taiko、Catch、Mania 每個模式的每一組，總決賽結束後的總分第 1 名各一位（最多 8 位，不是每一輪都發）。四選一：<br>・osu!supporter 1 個月<br>・獎金 4 美元<br>・約 4 美元的 Steam 遊戲<br>・留到下一期，跟下一期的獎品累積</li>
            <li><b>全勤獎</b>：至少一個模式，7 輪的圖池全部打完、每張都交了成績，就能進名單。抽 <b>3 位</b>，各送 osu!supporter 1 個月。<br>・每張圖都要有算分的成績：每輪 5 張，7 輪一共 35 張，作廢的重播不算。<br>・一個模式全勤就夠了：例如報了 osu! 和 Taiko，osu! 全部打完、Taiko 沒打完，一樣可以進名單。兩個模式都全勤也只進名單一次，抽中的機會一樣。</li>
            <li><b>參加獎</b>：至少有一張圖交了成績（有計分）就能進名單。抽 <b>1 位</b>，送 osu!supporter 1 個月。</li></ul>
            <div class="ev-small">🔔 得獎的玩家會收到通知：osu! 遊戲裡的私訊；有在 Discord 伺服器用 /link 綁定 osu! 帳號的人也會收到 Discord 私訊。兌換獎品請在 Discord 找 Hanabi（使用者名稱 <b>hanabihanabi</b>）。</div>
            <div class="ev-small">全勤獎和參加獎在總決賽結束後公開抽籤；名單人數不超過名額（全勤獎 3 人以下、參加獎 1 人）就不抽，名單上的人全部得獎。拿到冠軍獎的玩家，<b>全勤獎和參加獎的抽籤都不能參加</b>（任何一個模式拿到冠軍都一樣）：已經拿到冠軍獎了，請把其他得獎的機會留給其他人 🙏</div>
            <div class="ev-small">站長也有報名，但只是用來測試圖池：排行榜上看得到站長的成績，不過不算名次，也不參加冠軍獎和抽獎。</div></div>`,
        why: `<h3>活動分數怎麼算？<br>為什麼跟遊戲裡不一樣？</h3>
          <p><b>只要打得一樣，分數就一樣。</b>同一張圖、同樣的 300／100／50／miss、同樣的 combo，不管你用 osu!stable 還是 osu!lazer、有沒有開 NF，活動分數都會一模一樣。</p>
          <p><b>怎麼做到的：</b>重播檔（.osr）記錄了你每一下按鍵和游標的位置。網站照這些重新判定每一顆，再用活動的公式算分（osu! 是 70 萬 × combo ＋ 30 萬 × 準確率，Taiko、Catch、Mania 照 osu!lazer 的算法），最後乘上 mod 倍率。交成績後兩個分數都看得到；差太多的話站長會人工看重播確認。</p>
          <div><b>為什麼跟遊戲畫面不同：</b>stable 和 lazer 各有自己的算分方式（lazer 開 NF 還會直接砍半），同一局在兩邊會顯示不同的分數。活動不用遊戲顯示的分數，所以跟你在遊戲裡看到的會差一些，這是正常的。
            <table><tr><td>例：lazer 同一局（同一個重播檔）</td><td>遊戲畫面</td><td>活動分數</td></tr><tr><td>開 NF</td><td>393,590</td><td><b>667,165</b></td></tr><tr><td>如果沒開 NF</td><td>約 787,000</td><td><b>667,165</b></td></tr><tr><td>如果在 stable 開 V2+NF 打出一樣的結果</td><td>約 650,000–690,000</td><td><b>667,165</b></td></tr></table>
            <span style="color:var(--text-faint);font-size:12px">lazer 的 NF 會砍半，stable 開 V2 的 NF 不會，所以遊戲畫面可以差到一倍；活動分數三種都一樣。（「約」是換算的：lazer 不開 NF ×2；stable 是活動分數上下約 3%，是我們實測 osu! 模式的差距。Taiko、Catch、Mania 跟 stable 開 V2 幾乎一樣，只差 mod 倍率和連打、香蕉的加分。）</span></div>`,
        poolsrc: `<div><h4>🎲 圖池怎麼來的</h4>全部是<b>過去真實比賽用過的圖</b>：osu! wiki 上有寫參賽排名範圍的比賽、社群整理的比賽圖池、主辦方公開的圖池表（世界賽太難，只在圖不夠時當備用）。只用跟你這一組排名範圍相同的比賽。</div>
          <div><h4>每一輪怎麼抽</h4>比賽的階段對到同名的一輪（Qualifiers、RO64、RO128 都算熱身輪）。每個分類從好幾場比賽同一階段、同一分類的圖裡抽 1 張（例如 8 強的 HD，就是從各比賽 8 強圖池的 HD 圖裡抽），星數在這一輪的中心星數 ±0.5★ 內；這個階段的圖不夠時，只從更早的階段補，不會拿更後面階段的圖。中心星數一輪比一輪高，圖也來自越後面的階段，所以一輪比一輪難；但單張圖的星數不一定比上一輪高：同一分類的圖考的技巧不一樣，有的星數低一點卻更難。整場不會重複。圖池在活動開始前就抽好固定了，每一輪開放時才公開。（12/19 依玩家回饋調整：第 2～7 輪照這個規則重抽，Mania 5–7 位數組加入 5 位數以上的比賽，熱身輪 Mania 5–7 位數組的 SV 換了一張。）</div>
          <div><h4>分類是什麼</h4><span class="ev-slot NM">NM</span> 不開 mod　<span class="ev-slot HD">HD</span> <span class="ev-slot HR">HR</span> <span class="ev-slot DT">DT</span> 開那個 mod　<span class="ev-slot FM">FM</span> 自選 mod（熱身輪早期圖池很少有 FM，改成 2 張 NM）<br>Mania 4K：<span class="ev-slot RC">RC</span> 單點為主（Rice）　<span class="ev-slot LN">LN</span> 長條為主（Long Note）　<span class="ev-slot HB">HB</span> 混合（Hybrid）　<span class="ev-slot SV">SV</span> 譜面速度會變（Slider Velocity）；RC 在比賽圖池裡最多，所以每輪抽 2 張。</div>`,
    };
    const INFO_EN = {
        sub: 'osu!, Taiko, Catch and Mania are separate contests; you can sign up for several',
        cols: `<div class="ev-col"><h3>🗓️ How it runs</h3><ol>
            <li><b>Sign up</b>: sign in with your osu! account and pick your modes. Your group follows your <b>official osu! rank</b> in that mode when you sign up (Akatsuki and Mamestagram ranks do not count): osu! / Mania 1–4 digit or 5–7 digit; Taiko / Catch 1–3 digit or 4–7 digit (looked up for you; with no rank you go in 5–7 digit (Taiko / Catch: 4–7 digit), and the sign-up box tells you first). <b>Sign-up is open until round 1 ends ({SIGNUP_END}, 23:59 UTC)</b>, not after; late players are grouped by their rank when they sign up, and rounds they missed count as 0. If a group has fewer than 3 players when the event starts, they play the other group\u0027s pool all season and are ranked with it (so do players who join later). Groups are settled when the event starts: later sign-ups that bring a group up to 3 don&#39;t split it back out by themselves, but the owner may let that group go back to its own pool and ranking (as with season 1&#39;s taiko 1–3 digit group).</li>
            <li><b>No need to join the Discord server</b>: sign up on the website and you are in; you can hand in everything on the website or in the app.</li>
            <li><b>7 rounds</b>: Warmup → Round of 32 → Round of 16 → Quarterfinals → Semifinals → Finals → Grand Finals. The names only mean each round is harder than the last: maps come from the same stage of real tournaments. Nobody is knocked out; everyone plays all 7.</li>
            <li><b>3 days a round</b>: opens on day 1 at 00:00 UTC, closes on day 3 at 23:59 UTC, and the next round starts right away.</li>
            <li><b>Play and hand in</b>: download <b>your group\u0027s</b> 5 maps of the round, play, then hand in your replays (.osr). Three ways, scored exactly the same:<br>• <b>Website</b>: drop them in the hand-in box under "This round"<br>• <b>Hanabi desktop app</b>{APP_EN}: hands them in by itself<br>• <b>Discord</b>: type <code>/submit</code> in the server with the replay attached; the result comes as a DM<br>Until the round closes you can keep improving; your best play on each map counts.</li>
            <li><b>Results</b>: everyone\u0027s scores for a round appear when the next round opens; until then you see only your own.</li>
            <li><b>The end</b>: after the Grand Finals close, the final standings and prizes are announced.</li></ol></div>
          <div class="ev-col"><h3>📋 Rules</h3><ul>
            <li><b>osu!stable</b> (private servers too): <b>ScoreV2</b> is required.</li>
            <li><b>osu!lazer</b>: already scores the V2 way, nothing to add; <b>Classic (CL)</b> is recommended, its judging is closer to the site\u0027s. DT at its default speed, no mod settings changed.</li>
            <li><b>Mods per slot</b>: NM no mod; HD / HR / DT that mod; FM one of HD, HR, HDHR, FL, EZ, EZFL (not no mod). In <b>Catch</b>, HD may be added on HR and DT maps as a help.</li>
            <li><b>Mania</b>: 4K only. MR (mirror), FI (Fade In), FL and HD may be added on any map, for no bonus; HR and DT are not allowed.</li>
            <li><b>NF is optional</b>: it doesn\u0027t change the score (×1.00), it only keeps you from failing, since a failed play leaves no replay to hand in.</li>
            <li>A play must be made during its round (the time in the replay).</li>
            <li>Only <b>your own group\u0027s maps of this round</b> count: plays of the other group\u0027s pool score nothing.</li>
            <li>Hand in only your own plays: the player name in the replay must match the osu! account you signed up with. Please don\u0027t change your osu! name during the event: replays played before a rename won\u0027t match.</li>
            <li>Replays played on the private servers <b>Akatsuki</b> and <b>Mamestagram</b> count too, with the same rules and scoring; sign-up and groups still go by your official osu! rank. If your name there differs from your osu! name, bind that account in the sign-up box first (with a code on your userpage there).</li>
            <li>One player, one osu! account. No playing for someone else, no cheats or modified clients. Breaking this loses your place and any prize; the owner may ask winners for a recording of their play, and checks before giving prizes that the account is not restricted by osu!.</li>
            <li>The owner checks replays. Bad scores are removed; serious cases are disqualified.</li></ul></div>
          <div class="ev-col"><h3>🧮 Scoring</h3>
            <div>The <b>event score</b> is worked out by the site from your replay with the event\u0027s own formula. <b>It is not your in-game score.</b> Rankings and prizes use the event score only.</div>
            <ul style="margin-top:8px">
              <li><b>Per map</b>: at most 1,000,000, times the mod multiplier. osu!: 700,000 for combo + 300,000 for accuracy, as ScoreV2 (accuracy¹⁰). <b>Taiko, Catch and Mania</b> follow osu!lazer\u0027s scoring (almost the same as stable with ScoreV2): Taiko 250,000 for combo + 750,000 for accuracy; Catch mostly combo, with droplets counted on their own; Mania 150,000 for combo + 850,000 for accuracy, so accuracy (your share of MAX) is what counts.</li>
              <li><b>What doesn't count</b>: an osu! spinner is judged once like any other object (by how many turns you made), but extra-spin bonus is not counted; Taiko drumrolls (yellow bars) and swells, and Catch bananas, add nothing at all, to the score, accuracy or combo. The same on stable, lazer and private servers. (With ScoreV2 on stable, the game also counts each drumroll and swell as one 300 / 100 / miss, so its results screen may show a slightly different accuracy; lazer and stable without V2 don\u0027t. The event counts notes only, one rule for everyone.)</li>
              <li><b>A round</b> = the event scores of its 5 maps added up; <b>the total</b> = all 35 maps of the 7 rounds. A map you didn\u0027t hand in scores 0.</li>
              <li>Equal totals play a tiebreaker map.</li></ul>
            ${MULT_TABLE([['NF', '1.00'], ['HD', '1.06'], ['HR', '1.10'], ['DT', '1.20'], ['FL', '1.12'], ['EZ (FM only) osu!', '1.75'], ['EZ (FM only) Taiko / Catch', '0.50'], ['Mania MR / FI / FL / HD', '1.00'], ['Catch HD (with HR / DT)', '1.00']])}
            <div class="ev-small">Two mods multiply, e.g. HDHR ×1.166, EZFL ×1.96 (EZFL in Taiko / Catch is ×0.56; in Catch, HDHR counts as HR ×1.10). In Taiko and Catch EZ only makes the map easier, so it scores below no mod.</div></div>
          <div class="ev-col"><h3>🏆 Prizes</h3><ul>
            <li><b>Champion</b>: first place by total after the Grand Finals, in each group of each mode (up to 8 players; not per round). Pick one:<br>· 1 month of osu!supporter<br>· US$4<br>· a Steam game of about US$4<br>· carry it over to the next season</li>
            <li><b>Full attendance</b>: hand in every map of all 7 rounds in at least one mode. <b>3 players</b> are drawn, 1 month of osu!supporter each.<br>・Every map needs a counted score: 5 maps a round, 35 in all; rejected replays do not count.<br>・One mode is enough: signed up for osu! and Taiko, finished every osu! map but not every Taiko one? You are still in. Full attendance in two modes still puts you in the list once, with the same chance.</li>
            <li><b>Taking part</b>: at least one map with a counted score. <b>1 player</b> is drawn for 1 month of osu!supporter.</li></ul>
            <div class="ev-small">🔔 Winners are told by a private message in osu!, and by a Discord DM too if they linked their osu! account with /link in the Discord server. To claim a prize, contact Hanabi on Discord (username <b>hanabihanabi</b>).</div>
            <div class="ev-small">Both draws are public, after the Grand Finals; a list no longer than its prizes (3 or fewer for full attendance, 1 for taking part) is not drawn: everyone on it wins. Champions (of any mode) <b>are left out of both draws</b> (full attendance and taking part): you already have a prize, so the other chances go to everyone else 🙏</div>
            <div class="ev-small">The owner also signed up, only to test the pools: the owner's scores show on the leaderboard, but take no place and win no prizes (no champion prize, in neither draw).</div></div>`,
        why: `<h3>How is the event score worked out? Why isn\u0027t it my game\u0027s score?</h3>
          <p><b>Play the same, score the same.</b> Same map, same 300 / 100 / 50 / misses, same combo: the event score is identical on osu!stable or osu!lazer, with NF or without.</p>
          <p><b>How:</b> your replay (.osr) records every key press and where your cursor was. The site judges every object again from it, then scores with the event formula (osu!: 700,000 × combo + 300,000 × accuracy; Taiko, Catch and Mania as osu!lazer scores them), times the mod multiplier. After you hand in you see both scores; if they differ a lot, the owner watches the replay.</p>
          <div><b>Why it differs from the game:</b> stable and lazer each score their own way (lazer\u0027s NF even halves the score), so the same play shows different numbers in each. The event doesn\u0027t use the game\u0027s number, so yours will differ a little. That\u0027s expected.
            <table><tr><td>Example: one lazer play (one replay)</td><td>Game</td><td>Event</td></tr><tr><td>With NF</td><td>393,590</td><td><b>667,165</b></td></tr><tr><td>Had it been without NF</td><td>~787,000</td><td><b>667,165</b></td></tr><tr><td>The same play on stable, V2 + NF</td><td>~650,000–690,000</td><td><b>667,165</b></td></tr></table>
            <span style="color:var(--text-faint);font-size:12px">lazer\u0027s NF halves the score, stable\u0027s with V2 doesn\u0027t, so the game\u0027s number can differ twofold; the event score is the same all three times. (“~” is worked out: lazer without NF ×2; for stable, about ±3%, what we measured in osu! mode. Taiko, Catch and Mania are almost the same as stable with V2, apart from mod multipliers and the drumroll and banana bonus.)</span></div>`,
        poolsrc: `<div><h4>🎲 Where the maps come from</h4>All of them were <b>played in real past tournaments</b>: tournaments on the osu! wiki that list a rank range, community-collected tournament pools and the organisers' own pool sheets (World Cups only when maps run short: they are very hard). Only tournaments for your group\u0027s rank range are used.</div>
          <div><h4>How a round is drawn</h4>Each tournament stage goes to the round of the same name (Qualifiers, RO64 and RO128 count as Warmup). Each category draws 1 map from that category at the same stage of several tournaments (Quarterfinals HD comes from the HD maps of their Quarterfinals pools), within ±0.5★ of the round\u0027s centre; when a stage is short of maps, only earlier stages fill in, never later ones. The centre goes up every round and the maps come from later stages, so each round is harder than the last; but one map\u0027s stars aren\u0027t always higher than the round before: maps in a category test different skills, and a lower-star map can be the harder one. No map comes twice. The whole pool was drawn and fixed before the start; each round is revealed when it opens. (Changed on 12/19 after player feedback: rounds 2–7 were drawn again by this rule, Mania 5–7 digit got tournaments for 5-digit players and above, and its Warmup SV map was replaced.)</div>
          <div><h4>The categories</h4><span class="ev-slot NM">NM</span> no mod　<span class="ev-slot HD">HD</span> <span class="ev-slot HR">HR</span> <span class="ev-slot DT">DT</span> that mod　<span class="ev-slot FM">FM</span> free mod (early pools rarely have FM, so Warmup has 2 NM instead)<br>Mania 4K: <span class="ev-slot RC">RC</span> mostly single notes (rice)　<span class="ev-slot LN">LN</span> mostly long notes　<span class="ev-slot HB">HB</span> hybrid　<span class="ev-slot SV">SV</span> changing scroll speed; RC is the biggest category in tournament pools, so each round has 2.</div>`,
    };

    /* ---------- 📝 回饋 (owner 2026-12-22: the players' feedback form after the season, layout A) ----------
       netlify/functions/event-feedback.js. The tab shows once the owner opens the form (after the Grand Finals
       are scored and the winners settled), and always for the owner: the form as players see it, the answers
       added up, and the switch and osu! message. */
    const FB = { status: null, me: null, all: null, sub: 'form', msg: '', busy: false, armed: false, pmTo: null, pmText: null };
    // a draft only: the owner approves the exact words before anything is sent (one osu! message a line)
    const FB_PM = () => `嗨！我是 Hanabi，謝謝你報名 HAVE FUN !! osu! 活動第一期 🎆 回饋表單還開著，如果還沒填的話，不好意思占用你一點時間，告訴我們第二期要怎麼調整：https://osu.hanabirn.xyz/?evtab=feedback#event
Hi! Thanks for signing up for HAVE FUN !! osu! season 1. The feedback form is still open; if you haven't answered yet, tell us what to change for season 2 (sign in with osu!, can be anonymous): https://osu.hanabirn.xyz/?evtab=feedback#event`;
    if (/[?&]evtab=feedback\b/.test(location.search)) S.view = 'feedback';
    async function fbApi(path, body) {
        const u = authed();
        const opts = { headers: u ? { Authorization: `Bearer ${u.token}` } : {} };
        if (body) Object.assign(opts, { method: 'POST', body: JSON.stringify(body), headers: { ...opts.headers, 'Content-Type': 'application/json' } });
        const res = await fetch(API + withTest(`event-feedback${path}`), opts);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw Object.assign(new Error(errText(data, res.status)), { status: res.status, data });
        return data;
    }
    async function fbLoad() {
        if (S.sim) return;
        FB.as = (authed() || {}).id || null;
        try {
            FB.status = authed() ? await fbApi('') : await fbApi('?status');
            FB.me = authed() ? FB.status : null;
            if (isOwner()) FB.all = await fbApi('?all');
        } catch { FB.status = FB.status || { open: false }; }
        render();
    }
    const fbShown = () => !S.sim && (isOwner() || (FB.status && FB.status.open));
    const FB_WHY = () => [['time', '⏰ ' + L('沒時間', 'No time')], ['forgot', '🙈 ' + L('忘記了', 'Forgot')], ['hard', '🥵 ' + L('圖太難', 'Maps too hard')], ['easy', '😴 ' + L('圖太簡單', 'Maps too easy')], ['maps', '👎 ' + L('不喜歡那輪的圖', 'Didn’t like that round’s maps')], ['submit', '📤 ' + L('交成績太麻煩', 'Handing in was a hassle')], ['behind', '🐢 ' + L('覺得追不上了', 'Felt too far behind')], ['other', '✏️ ' + L('其他', 'Other')]];
    const FB_HOW = () => [['discord', L('Discord 公告', 'Discord announcement')], ['site', L('網站', 'The website')], ['friend', L('朋友', 'A friend')], ['osupm', L('osu! 私訊', 'osu! message')], ['other', L('其他', 'Other')]];
    const FB_VIA = () => [['site', L('網站上傳重播', 'Upload on the site')], ['bot', 'Discord /submit'], ['app', L('桌面 App', 'Desktop app')], ['mixed', L('都有', 'A mix')]];
    const FB_WANT = () => [['7k', '🎹 Mania 7K'], ['more', '➕ ' + L('更多輪', 'More rounds')], ['fewer', '➖ ' + L('更少輪', 'Fewer rounds')], ['maps', '🗺 ' + L('每輪更多圖', 'More maps a round')], ['team', '👥 ' + L('雙人／隊伍賽', 'Duo / team play')], ['1v1', '⚔️ ' + L('直接 1v1 對戰', 'Head-to-head 1v1')], ['theme', '🎨 ' + L('主題圖池', 'Themed pools')], ['prizes', '🎁 ' + L('不同的獎品', 'Different prizes')], ['other', '✏️ ' + L('其他', 'Other')]];
    const FB_ROUNDS = () => [['0', L('一輪都沒打', 'None')], ['1-2', L('1～2 輪', '1–2 rounds')], ['3-4', L('3～4 輪', '3–4 rounds')], ['5-6', L('5～6 輪', '5–6 rounds')], ['7', '🏅 ' + L('7 輪全部', 'All 7')]];
    const FB_LEN = () => [['short', L('太短', 'Too short')], ['ok', L('剛好', 'Just right')], ['long', L('太長', 'Too long')]];
    const FB_HIDDEN = () => [['like', L('喜歡', 'Like it')], ['same', L('沒差', 'Don’t mind')], ['live', L('想即時看', 'Want them live')]];
    const FB_NEXT = () => [['yes', '🙌 ' + L('一定會', 'Definitely')], ['maybe', '🤔 ' + L('看時間', 'If I have time')], ['no', '🙅 ' + L('不會', 'No')]];
    const FB_FACES = () => [['😫', L('很差', 'Bad')], ['😕', L('不太好', 'Meh')], ['😐', L('普通', 'OK')], ['🙂', L('不錯', 'Good')], ['🤩', L('超棒', 'Great')]];
    const FB_RATES = () => [['maps', L('選出來的圖好不好玩', 'Were the chosen maps fun')], ['submit', L('交成績方不方便', 'Was handing in easy')], ['formula', L('活動分數的算法看得懂嗎', 'Was the event score clear')], ['groups', L('分組公平嗎', 'Were the groups fair')], ['page', L('活動頁面好不好用', 'Was the event page easy to use')]];

    function fbForm() {
        // what was picked but not sent yet (a failed send redraws the page) wins over what was sent
        const a = (FB.draft && FB.draft.answers) || (FB.me && FB.me.mine && FB.me.mine.answers) || {};
        const u = authed();
        const has = (k, v) => (Array.isArray(a[k]) ? a[k].includes(v) : a[k] === v);
        const chips = (name, items, multi, color) => `<div class="fb-chips">${items.map(([v, t]) => `<label class="fb-chip"${color ? ` style="--c:${color}"` : ''}><input type="${multi ? 'checkbox' : 'radio'}" name="${name}" value="${v}"${has(name, v) ? ' checked' : ''}${v === 'other' ? ' data-fbother' : ''}><span>${t}</span></label>`).join('')}</div>${items.some(([v]) => v === 'other') ? `<input type="text" class="fb-other${has(name, 'other') ? ' on' : ''}" name="${name}Other" maxlength="120" value="${esc(a[name + 'Other'] || '')}" placeholder="${L('寫下其他的…', 'Tell us more…')}">` : ''}`;
        const modes = `<div class="fb-modes">${MODES.map((m) => `<label class="fb-mode"><input type="checkbox" name="modes" value="${m.key}"${has('modes', m.key) || (!a.modes && S.mine && S.mine.modes && S.mine.modes[m.key]) ? ' checked' : ''}><span><img src="${m.icon}" alt="">${m.key === 'mania' ? 'Mania 4K' : m.label}</span></label>`).join('')}</div>`;
        const faces = `<div class="fb-faces">${FB_FACES().map(([e, t], i) => `<label class="fb-face"><input type="radio" name="fun" value="${i + 1}"${a.fun === i + 1 ? ' checked' : ''}><span>${e}<small>${t}</small></span></label>`).join('')}</div>`;
        const grad = `<div class="fb-grad">${[1, 2, 3, 4, 5].map((i) => `<label><input type="radio" name="diff" value="${i}"${a.diff === i ? ' checked' : ''}><span></span></label>`).join('')}</div><div class="fb-ends"><span>${L('太簡單', 'Too easy')}</span><span>${L('剛好', 'Just right')}</span><span>${L('太難', 'Too hard')}</span></div>`;
        const stars = (k) => `<span class="fb-stars">${[5, 4, 3, 2, 1].map((i) => `<label title="${i}"><input type="radio" name="${k}" value="${i}"${a[k] === i ? ' checked' : ''}><span>★</span></label>`).join('')}</span>`;
        const req = '<b class="fb-req">*</b>';
        const subs = (S.mine && S.mine.subs) || [];
        const rounds = new Set(subs.map((x) => x.round)).size;
        const maps = new Set(subs.map((x) => `${x.mode}:${x.beatmapId}`)).size;
        const row = (S.data && S.data.standings || []).filter((r) => !r.tester).findIndex((r) => u && String(r.id) === String(u.id));
        const saved = FB.me && FB.me.mine;
        return `<form class="fb" data-fbform>
          <header class="fb-hero"><div><h2>${L('謝謝你參加', 'Thanks for playing in')} <em>HAVE FUN !! Season 1</em></h2>
            <p>${L('不好意思占用你一點時間，請告訴我們哪裡做得不錯、好玩，或是哪裡要改的。我們會在第二期照大家的意見去做調整。標 <b class="fb-req">*</b> 的是必填的。', 'Sorry to take a moment of your time: tell us what went well, what was fun, or what should change. We’ll adjust season 2 based on what everyone says. <b class="fb-req">*</b> is required.')}</p>
            <div class="fb-who">${u ? `<img src="https://a.ppy.sh/${esc(u.id)}" alt=""><span>${L(`以 <b>${esc(u.username)}</b> 的身分填寫`, `Answering as <b>${esc(u.username)}</b>`)}</span>` : ''}<label class="fb-anon"><input type="checkbox" name="anon"${(FB.draft ? FB.draft.anon : saved && saved.anon) ? ' checked' : ''}><span>🕶 ${L('匿名送出', 'Send anonymously')}</span></label></div></div>
            <div class="fb-stat"><div><b>${rounds}</b><small>${L('你打的輪數', 'rounds played')}</small></div><div><b>${maps}</b><small>${L('交的圖', 'maps handed in')}</small></div>${row >= 0 ? `<div><b>#${row + 1}</b><small>${MODES.find((m) => m.key === S.mode).label} ${groupName(S.mode, S.group)}</small></div>` : ''}</div></header>
          <div class="fb-cols">
            <section class="fb-card" style="--c:#4ea3ff"><h3><i>🎮</i>${L('你的參加情況', 'How you took part')}</h3>
              <div class="fb-q"><span class="fb-t">${L('參加了哪些模式', 'Which modes you played')}${req}</span>${modes}</div>
              <div class="fb-q"><span class="fb-t">${L('大約打了幾輪', 'About how many rounds')}${req}</span>${chips('rounds', FB_ROUNDS(), false, '#4ea3ff')}</div>
              <div class="fb-q"><span class="fb-t">${L('沒有每輪都打的原因', 'Why not every round')}<small>${L('可複選', 'pick any')}</small></span>${chips('why', FB_WHY(), true, '#4ea3ff')}</div>
              <div class="fb-two"><div class="fb-q"><span class="fb-t">${L('怎麼知道這個活動的', 'How you heard of it')}</span>${chips('how', FB_HOW(), false, '#4ea3ff')}</div>
                <div class="fb-q"><span class="fb-t">${L('大多用什麼交成績', 'How you handed in')}</span>${chips('via', FB_VIA(), false, '#4ea3ff')}</div></div>
            </section>
            <section class="fb-card" style="--c:var(--pink)"><h3><i>⭐</i>${L('給個分數', 'Rate it')}</h3>
              <div class="fb-q"><span class="fb-t">${L('整體來說，這次活動好玩嗎', 'Overall, was the event fun')}${req}</span>${faces}</div>
              <div class="fb-two"><div class="fb-q"><span class="fb-t">${L('圖池的難度', 'How hard the pools were')}<small>${L('對你的分組來說', 'for your group')}</small></span>${grad}</div>
                <div class="fb-q"><span class="fb-t">${L('每輪 3 天', '3 days a round')}</span>${chips('len', FB_LEN())}<span class="fb-t fb-t2">${L('別人的分數到下一輪才公開', 'Others’ scores shown only next round')}</span>${chips('hidden', FB_HIDDEN())}</div></div>
              ${FB_RATES().map(([k, t]) => `<div class="fb-rate"><span>${t}</span>${stars(k)}</div>`).join('')}
            </section>
            <section class="fb-card" style="--c:#ffd166"><h3><i>🚀</i>${L('下一期', 'Next season')}</h3>
              <div class="fb-q"><span class="fb-t">${L('會參加第二期嗎', 'Will you play season 2')}${req}</span>${chips('next', FB_NEXT(), false, '#ffd166')}</div>
              <div class="fb-q"><span class="fb-t">${L('第二期想要什麼', 'What you’d like in season 2')}<small>${L('可複選', 'pick any')}</small></span>${chips('want', FB_WANT(), true, '#ffd166')}</div>
              <div class="fb-q"><span class="fb-t">${L('這期最喜歡的一張圖', 'Your favourite map this season')}</span><input type="text" name="fav" maxlength="200" value="${esc(a.fav || '')}" placeholder="${L('歌名或圖的連結', 'Song name or map link')}"></div>
              <div class="fb-q"><span class="fb-t">${L('遇到的問題或 bug', 'Problems or bugs you ran into')}</span><textarea name="bugs" rows="2" maxlength="1500" placeholder="${L('上傳出錯、分數怪怪的、看不懂的地方…', 'Upload errors, odd scores, anything unclear…')}">${esc(a.bugs || '')}</textarea></div>
              <div class="fb-q"><span class="fb-t">${L('還想說的話', 'Anything else')}</span><textarea name="words" rows="2" maxlength="1500" placeholder="${L('任何建議，或想對主辦說的話', 'Ideas, or a word for the organiser')}">${esc(a.words || '')}</textarea></div>
            </section>
          </div>
          <footer class="fb-foot"><p>${FB.msg || (saved ? `✅ ${L('已經送出了，改完再按一次就會更新。', 'Sent. Change anything and send again to update it.')}` : L('送出後，表單開放期間都可以回來改。勾「匿名」的話，主辦只看得到答案、看不到是誰。', 'You can come back and change it while the form is open. Anonymous: the organiser sees the answers, not who wrote them.'))}</p>
            <button type="submit" class="fb-send"${FB.busy ? ' disabled' : ''}>${FB.busy ? L('送出中…', 'Sending…') : saved ? L('更新回饋', 'Update') : L('送出回饋 ✨', 'Send ✨')}</button></footer>
        </form>`;
    }
    function fbCollect(form) {
        const f = new FormData(form);
        const one = (k) => f.get(k) || undefined;
        const num = (k) => (f.get(k) ? Number(f.get(k)) : undefined);
        const a = { modes: f.getAll('modes'), why: f.getAll('why'), want: f.getAll('want'), rounds: one('rounds'), how: one('how'), via: one('via'), len: one('len'), hidden: one('hidden'), next: one('next') };
        for (const k of ['fun', 'diff', 'maps', 'submit', 'formula', 'groups', 'page']) a[k] = num(k);
        for (const k of ['whyOther', 'howOther', 'wantOther', 'fav', 'bugs', 'words']) a[k] = String(f.get(k) || '').trim();
        return { answers: a, anon: f.get('anon') === 'on' };
    }
    async function fbSend(form) {
        const body = fbCollect(form);
        FB.draft = body;
        const miss = [!body.answers.modes.length && L('模式', 'modes'), !body.answers.rounds && L('輪數', 'rounds'), !body.answers.fun && L('好不好玩', 'fun'), !body.answers.next && L('第二期', 'season 2')].filter(Boolean);
        if (miss.length) { FB.msg = `⚠️ ${L('還沒填：', 'Still to answer: ')}${miss.join(L('、', ', '))}`; render(); return; }
        FB.busy = true; FB.msg = ''; render();
        try {
            const r = await fbApi('', body);
            FB.me = { ...FB.me, mine: r.mine };
            FB.draft = null;
            FB.msg = `🎉 ${L('謝謝你！回饋已經送出，表單開放期間都可以回來改。', 'Thank you! Your feedback is in; you can change it while the form is open.')}`;
            if (isOwner()) FB.all = await fbApi('?all').catch(() => FB.all);
        } catch (err) { FB.msg = `⚠️ ${esc(err.message)}`; }
        FB.busy = false; render();
    }

    // the owner: the answers added up
    function fbResults() {
        const D = FB.all;
        if (!D) return `<p class="ev-small">${L('載入中…', 'Loading…')}</p>`;
        const list = D.answers || [];
        const n = list.length;
        if (!n) return `<p class="fb-empty">${L('還沒有人填。', 'No answers yet.')} ${L('可以填的玩家：', 'Players who may answer:')} <b>${D.eligible}</b></p>`;
        const count = (k, items) => { const c = {}; for (const x of list) [].concat(x.answers[k] ?? []).forEach((v) => { c[v] = (c[v] || 0) + 1; }); return items.map(([v, t]) => ({ t, v: c[v] || 0 })); };
        const bars = (title, rows) => { const max = Math.max(1, ...rows.map((r) => r.v)); return `<div class="fb-rq"><b>${title}</b>${rows.map((r) => `<div class="fb-rb"><span>${r.t}</span><i><em style="width:${(r.v / max * 100).toFixed(0)}%"></em></i><small>${r.v}</small></div>`).join('')}</div>`; };
        const avg = (k) => { const v = list.map((x) => x.answers[k]).filter((x) => x != null); return v.length ? v.reduce((p, q) => p + q, 0) / v.length : null; };
        const texts = list.flatMap((x) => [['fav', '🎵'], ['bugs', '🐞'], ['words', '💬'], ['whyOther', '✏️'], ['howOther', '✏️'], ['wantOther', '✏️']].filter(([k]) => x.answers[k]).map(([k, ic]) => ({ ic, k, text: x.answers[k], who: x.anon ? L('匿名', 'Anonymous') : x.username, at: x.updated || x.at })));
        const avgRow = (t, k) => { const v = avg(k); return `<div class="fb-avg"><span>${t}</span><b>${v == null ? '—' : v.toFixed(2)}</b><small>/ 5</small></div>`; };
        return `<div class="fb-res">
          <div class="fb-res-head"><b>${n}</b> / ${D.eligible} ${L('位可以填的玩家已經填了', 'players who may answer have answered')}</div>
          <div class="fb-res-cols">
            <div class="fb-card" style="--c:var(--pink)"><h3><i>⭐</i>${L('平均分數', 'Average ratings')}</h3>${avgRow(L('整體好玩', 'Fun overall'), 'fun')}${avgRow(L('圖池難度（3 是剛好）', 'Pool difficulty (3 = right)'), 'diff')}${FB_RATES().map(([k, t]) => avgRow(t, k)).join('')}
              ${bars(L('每輪 3 天', '3 days a round'), count('len', FB_LEN()))}${bars(L('分數下一輪才公開', 'Scores shown next round'), count('hidden', FB_HIDDEN()))}</div>
            <div class="fb-card" style="--c:#4ea3ff"><h3><i>🎮</i>${L('參加情況', 'Taking part')}</h3>${bars(L('模式', 'Modes'), count('modes', MODES.map((m) => [m.key, m.label])))}${bars(L('輪數', 'Rounds'), count('rounds', FB_ROUNDS()))}${bars(L('沒每輪都打的原因', 'Why not every round'), count('why', FB_WHY()))}${bars(L('怎麼知道的', 'How they heard'), count('how', FB_HOW()))}${bars(L('交成績的方式', 'How they handed in'), count('via', FB_VIA()))}</div>
            <div class="fb-card" style="--c:#ffd166"><h3><i>🚀</i>${L('下一期', 'Next season')}</h3>${bars(L('會參加第二期嗎', 'Season 2?'), count('next', FB_NEXT()))}${bars(L('想要什麼', 'Wanted'), count('want', FB_WANT()))}</div>
            <div class="fb-card fb-texts" style="--c:#7ddc6a"><h3><i>💬</i>${L('文字回答', 'Written answers')} <small>${texts.length}</small></h3>${texts.length ? texts.map((x) => `<div class="fb-tx"><span>${x.ic}</span><p>${esc(x.text)}</p><small>${esc(x.who)}</small></div>`).join('') : `<p class="ev-small">${L('還沒有。', 'None yet.')}</p>`}</div>
          </div></div>`;
    }
    // the owner: open / close, and the osu! message to every player who may answer
    function fbAdmin() {
        const open = FB.status && FB.status.open;
        const text = FB.pmText ?? FB_PM();
        return `<div class="fb-admin">
          <div class="fb-card" style="--c:${open ? '#2f9e5b' : '#888'}"><h3><i>${open ? '🟢' : '⚪'}</i>${open ? L('回饋表單開放中', 'The form is open') : L('回饋表單還沒開放', 'The form is closed')}</h3>
            <p class="ev-small">${L('等總決賽算完分、排名和得獎名單都確認之後再開放。開放後，「📝 回饋」分頁會出現在每個人的活動頁，只有報名活動的玩家能送出。', 'Open it once the Grand Finals are scored and the standings and winners are settled. Then the 📝 tab shows for everyone; only players who signed up can send.')}</p>
            <button class="ev-btn ${open ? '' : 'pink'}" data-fbopen="${open ? '0' : '1'}"${FB.busy ? ' disabled' : ''}>${open ? L('關閉表單', 'Close the form') : L('開放填寫', 'Open the form')}</button></div>
          <div class="fb-card" style="--c:#4ea3ff"><h3><i>📨</i>${L('用 osu! 私訊通知玩家', 'Tell the players by osu! message')}</h3>
            <p class="ev-small">${L('表單開放滿一週後，從站長的 osu! 帳號提醒還沒填的報名玩家（已經填的人不會收到）。一行一則訊息，每行不要超過約 150 個中文字。', 'One week after the form opens, a reminder from the owner’s osu! account to the signed-up players who haven’t answered (those who have get nothing). One message a line, each under about 150 Chinese characters.')}</p>
            ${fbWhen()}
            <textarea class="fb-pm" data-fbpm rows="4">${esc(text)}</textarea>
            <div class="fb-pm-row"><button class="ev-mini" data-fbdry>${L('先看收件名單', 'See who gets it')}</button>
              ${FB.pmTo && FB.pmTo.length ? `<button class="ev-btn ${FB.armed ? 'pink' : ''}" data-fbpmsend${FB.busy || (FB.sendAfter && nowT() < FB.sendAfter) ? ' disabled' : ''}>${FB.armed ? L(`再按一次，傳給 ${FB.pmTo.length} 人`, `Click again to send to ${FB.pmTo.length}`) : L(`傳給這 ${FB.pmTo.length} 人`, `Send to these ${FB.pmTo.length}`)}</button>` : ''}</div>
            ${FB.pmTo ? `<div class="fb-pm-to">${FB.pmTo.map((x) => `<span>${esc(x)}</span>`).join('')}</div>` : ''}
            ${FB.pmMsg ? `<p class="ev-small"><b>${FB.pmMsg}</b></p>` : ''}</div>
        </div>`;
    }
    // when the reminder may go out: one week after the form first opened (the test round: any time)
    function fbWhen() {
        const D = FB.all || {};
        const after = D.openedAt ? D.openedAt + 7 * 864e5 : null;
        const sent = D.pm ? `<br>📨 ${L(`上次寄出：${day(D.pm.at)}，${D.pm.n} 人`, `Last sent ${day(D.pm.at)} to ${D.pm.n}`)}` : '';
        if (S.test) return `<p class="ev-small fb-when">🧪 ${L('測試回合：隨時可以寄。', 'Test round: can be sent any time.')}${sent}</p>`;
        if (!after) return `<p class="ev-small fb-when">⏳ ${L('表單開放後才會開始算一週。', 'The week starts when the form opens.')}${sent}</p>`;
        return `<p class="ev-small fb-when">${nowT() < after ? `⏳ ${L(`${day(after)} 之後可以寄（還有 ${left(after)}）`, `Can be sent after ${day(after)} (${left(after)} to go)`)}` : `✅ ${L('已經滿一週，可以寄了。', 'A week has passed: it can be sent.')}`}${sent}</p>`;
    }
    function feedbackView() {
        const u = authed();
        let body;
        if (isOwner()) {
            const tabs = [['form', L('表單（玩家看到的）', 'The form (as players see it)')], ['res', `${L('結果', 'Answers')} ${FB.all ? `<span class="ev-count">${(FB.all.answers || []).length}</span>` : ''}`], ['admin', L('開放與私訊', 'Open · message')]];
            body = `<div class="ev-subtabs fb-subtabs">${tabs.map(([k, t]) => `<button class="${FB.sub === k ? 'on' : ''}" data-fbsub="${k}">${t}</button>`).join('')}</div>${FB.sub === 'res' ? fbResults() : FB.sub === 'admin' ? fbAdmin() : fbForm()}`;
        } else if (!FB.status || !FB.status.open) body = `<p class="fb-empty">${L('回饋表單還沒開放。', 'The feedback form isn’t open.')}</p>`;
        else if (!u) body = `<p class="fb-empty">📝 ${L('用 osu! 登入後就能填回饋表單（右上角的「登入」）。', 'Sign in with osu! (top right) to answer the feedback form.')}</p>`;
        else if (!FB.me || !FB.me.eligible) body = `<p class="fb-empty">${L('回饋表單只給有報名活動的玩家填。謝謝你來看！', 'The feedback form is for players who signed up for the event. Thanks for looking!')}</p>`;
        else body = fbForm();
        return `<div class="ev-panel">${body}</div>`;
    }
    function fbBind(el) {
        const form = el.querySelector('[data-fbform]');
        if (form) {
            form.addEventListener('submit', (e) => { e.preventDefault(); fbSend(form); });
            // "其他" opens a box to write in
            form.addEventListener('change', () => form.querySelectorAll('.fb-other').forEach((box) => {
                const name = box.name.replace(/Other$/, '');
                box.classList.toggle('on', !!form.querySelector(`[name="${name}"][value="other"]:checked`));
            }));
        }
        el.querySelectorAll('[data-fbsub]').forEach((b) => b.addEventListener('click', () => { FB.sub = b.dataset.fbsub; render(); }));
        el.querySelectorAll('[data-fbopen]').forEach((b) => b.addEventListener('click', async () => {
            FB.busy = true; render();
            try { FB.status = { ...FB.status, ...(await fbApi('', { open: b.dataset.fbopen === '1' })) }; } catch (err) { FB.pmMsg = '⚠️ ' + esc(err.message); }
            FB.busy = false; render();
        }));
        const pm = el.querySelector('[data-fbpm]');
        if (pm) pm.addEventListener('input', () => { FB.pmText = pm.value; FB.armed = false; });
        el.querySelectorAll('[data-fbdry]').forEach((b) => b.addEventListener('click', async () => {
            try {
                const r = await fbApi('', { pm: { dry: true } });
                FB.pmTo = r.to; FB.sendAfter = r.sendAfter; FB.armed = false;
                FB.pmMsg = r.to.length ? '' : `🎉 ${L('大家都填了，沒有要寄的人。', 'Everyone has answered: nobody to remind.')}`;
            } catch (err) { FB.pmMsg = '⚠️ ' + esc(err.message); }
            render();
        }));
        el.querySelectorAll('[data-fbpmsend]').forEach((b) => b.addEventListener('click', async () => {
            if (!FB.armed) { FB.armed = true; render(); return; } // a second click sends (no browser dialog)
            FB.busy = true; FB.armed = false; FB.pmMsg = L('傳送中…', 'Sending…'); render();
            try {
                const r = await fbApi('', { pm: { text: (FB.pmText ?? FB_PM()).split('\n') } });
                FB.all = await fbApi('?all').catch(() => FB.all);
                FB.pmMsg = `✅ ${L('已送出', 'Sent')}: ${(r.sent || []).length}${(r.offline || []).length ? ` · ${L('離線（osu! 會在上線時給他們）', 'offline (osu! delivers when they come on)')}: ${r.offline.length}` : ''}`;
            } catch (err) { FB.pmMsg = '⚠️ ' + esc(err.message); }
            FB.busy = false; render();
        }));
    }

    /* ---------- actions ---------- */
    function bind() {
        const el = root();
        fbBind(el);
        el.querySelectorAll('.ev-seg').forEach((seg) => seg.addEventListener('click', (e) => {
            const b = e.target.closest('button');
            if (!b || b.disabled) return;
            if (seg.dataset.k === 'mode') { S.mode = b.dataset.v; S.group = (S.mine && S.mine.modes && S.mine.modes[S.mode] && S.mine.modes[S.mode].group) || 'A'; }
            else S.group = b.dataset.v;
            load();
        }));
        el.querySelectorAll('[data-joinsrv]').forEach((b) => b.addEventListener('click', (e) => { if (typeof openServerJoin === 'function') openServerJoin(e, 'event'); else window.open('https://discord.gg/vVuGsm5YZF', '_blank', 'noopener'); }));
        el.querySelectorAll('[data-infosub]').forEach((b) => b.addEventListener('click', () => { S.infoSub = b.dataset.infosub; render(); }));
        el.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); const from = !b.closest('.ev-tabs'); S.view = b.dataset.view; render(); if (from) root().scrollIntoView({ block: 'start', behavior: 'smooth' }); }));
        el.querySelectorAll('[data-round]').forEach((b) => b.addEventListener('click', () => { const r = Number(b.dataset.round); S.pick = S.data && r === S.data.now ? null : r; S.view = 'pool'; render(); }));
        el.querySelectorAll('[data-goto]').forEach((b) => b.addEventListener('click', () => { S.view = 'score'; render(); const w = document.getElementById('ev-why'); if (w) w.scrollIntoView({ block: 'center' }); }));
        el.querySelectorAll('[data-test]').forEach((b) => b.addEventListener('click', () => {
            S.test = !S.test; S.data = null; S.mine = null; S.roster = null; S.group = null; RV.data = null; S.view = S.test ? 'pool' : 'info';
            FB.status = null; FB.all = null; FB.me = null; FB.pmTo = null;
            render(); load(); fbLoad(); if (S.test || isOwner()) loadReview();
        }));
        const aw = el.querySelector('.ev-aw-stage');
        if (aw && aw.querySelector('.ev-aw-tro')) import(new URL('js/event/trophy.js', document.baseURI).href).then((m) => (aw.isConnected ? m.mount(aw) : null)).catch((e) => console.warn('trophy', e)); // no 3D: the 🏆 stays
        el.querySelectorAll('[data-awm]').forEach((b) => b.addEventListener('click', () => { S.awardMode = b.dataset.awm; render(); }));
        el.querySelectorAll('[data-dwk]').forEach((b) => b.addEventListener('click', () => { if (S.spinning) return; S.drawKind = b.dataset.dwk; S.wheelRot = 0; S.notifyMsg = ''; render(); }));
        el.querySelectorAll('[data-dwgo]').forEach((b) => b.addEventListener('click', spinDraw));
        el.querySelectorAll('[data-dwsend]').forEach((b) => b.addEventListener('click', notifyWinners));
        el.querySelectorAll('[data-dwtest]').forEach((b) => b.addEventListener('click', async () => { S.notifyMsg = L('傳送中…', 'Sending…'); render(); try { await drawApi({ testPm: true }); S.notifyMsg = L('✅ 已送出，去 osu! 看看有沒有收到', '✅ Sent: check your osu! messages'); } catch (err) { S.notifyMsg = '⚠ ' + esc(err.message); } render(); }));
        el.querySelectorAll('[data-lball]').forEach((b) => b.addEventListener('click', () => { S.lbAll = !S.lbAll; render(); }));
        el.querySelectorAll('[data-sim]').forEach((b) => b.addEventListener('click', simToggle));
        el.querySelectorAll('[data-simplay]').forEach((b) => b.addEventListener('click', simPlay));
        el.querySelectorAll('[data-simstep]').forEach((b) => b.addEventListener('click', () => simGo(S.sim.t + Number(b.dataset.simstep) * SIM_STEP)));
        el.querySelectorAll('[data-simt]').forEach((b) => b.addEventListener('click', () => simGo(Number(b.dataset.simt))));
        el.querySelectorAll('[data-simrange]').forEach((b) => b.addEventListener('change', () => simGo(Number(b.value))));
        el.querySelectorAll('[data-rvf]').forEach((b) => b.addEventListener('click', () => { RV.filter = b.dataset.rvf; render(); }));
        el.querySelectorAll('[data-rvcopy]').forEach((b) => b.addEventListener('click', () => {
            const P = S.prizes; if (!P) return;
            const text = P[b.dataset.rvcopy].map((x) => x.username).join('\n');
            const done = () => { b.textContent = '✓ ' + L('已複製', 'Copied'); };
            (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(done, () => { const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove(); done(); });
        }));
        el.querySelectorAll('[data-rvm]').forEach((b) => b.addEventListener('click', () => { RV.mode = b.dataset.rvm; render(); }));
        el.querySelectorAll('[data-rvr]').forEach((b) => b.addEventListener('click', () => { RV.round = b.dataset.rvr === 'all' ? 'all' : Number(b.dataset.rvr); render(); }));
        el.querySelectorAll('[data-rvreload]').forEach((b) => b.addEventListener('click', () => { RV.data = null; render(); }));
        el.querySelectorAll('[data-rvset]').forEach((b) => b.addEventListener('click', () => { const [md5, d] = b.dataset.rvset.split('|'); rvPost({ replayMd5: md5, decision: d || null }); }));
        el.querySelectorAll('[data-rvwatch]').forEach((b) => b.addEventListener('click', () => { const [id, md5] = b.dataset.rvwatch.split('|'); rvWatch(id, md5, b); }));
        el.querySelectorAll('[data-rvdq]').forEach((b) => b.addEventListener('click', () => {
            const id = b.dataset.rvdq;
            if (rvDq(id)) return rvPost({ player: id, dq: false });
            if (RV.armed === `dq:${id}`) return rvPost({ player: id, dq: true }); // second click: no browser dialog
            RV.armed = `dq:${id}`; render();
        }));
        const rq = el.querySelector('.ev-rvq');
        if (rq) rq.addEventListener('input', () => { RV.q = rq.value; const pos = rq.selectionStart; render(); const n = root().querySelector('.ev-rvq'); n.focus(); n.setSelectionRange(pos, pos); });
        el.querySelector('[data-auto]')?.addEventListener('change', (e) => {
            try { localStorage.setItem(AUTO_KEY, e.target.checked ? '1' : '0'); } catch { /* ignore */ }
            if (e.target.checked) autoScan();
        });
        el.querySelector('[data-pickdb]')?.addEventListener('click', () => document.getElementById('osu-local-db-file')?.click());
        el.querySelector('[data-dbpath]')?.addEventListener('click', () => { if (typeof copyLocalDbPath === 'function') copyLocalDbPath(); });
        el.querySelectorAll('[data-wmode]').forEach((b) => b.addEventListener('click', () => { S.whoAll = false; S.mode = b.dataset.wmode; S.group = null; render(); }));
        el.querySelectorAll('[data-wall]').forEach((b) => b.addEventListener('click', () => { S.whoAll = true; render(); }));
        el.querySelector('[data-whoq]')?.addEventListener('input', (e) => {
            S.whoQ = e.target.value;
            const pos = e.target.selectionStart; render();
            const box = root().querySelector('[data-whoq]'); if (box) { box.focus(); box.setSelectionRange(pos, pos); }
        });
        el.querySelectorAll('[data-fx]').forEach((b) => b.addEventListener('click', () => showFormula(b.dataset.fx, Number(b.dataset.pid))));
        el.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', async () => {
            // the clipboard API can be refused (no focus, older app shells): fall back to a hidden text box
            const old = () => { const t = Object.assign(document.createElement('textarea'), { value: b.dataset.copy }); t.style.cssText = 'position:fixed;opacity:0'; document.body.append(t); t.select(); const ok = document.execCommand('copy'); t.remove(); return ok; };
            let ok = false;
            try { await Promise.race([navigator.clipboard.writeText(b.dataset.copy), new Promise((_, no) => setTimeout(no, 800))]); ok = true; } catch { ok = old(); }
            b.textContent = ok ? L('已複製', 'Copied') : '✗';
            setTimeout(() => { b.textContent = L('複製', 'Copy'); }, 1500);
        }));
        // the map's preview (js/osu.js playOsuPreview, with the site's mini player); the buttons follow what plays
        const syncPlay = () => el.querySelectorAll('.ev-play').forEach((b) => {
            const a = typeof osuCurrentAudio !== 'undefined' ? osuCurrentAudio : null;
            b.classList.toggle('playing', !!(a && !a.paused && !a.ended && String(a._setId) === b.dataset.play));
        });
        el.querySelectorAll('.ev-play').forEach((b) => b.addEventListener('click', (e) => {
            if (typeof playOsuPreview !== 'function') return;
            playOsuPreview(Number(b.dataset.play), e);
            const a = typeof osuCurrentAudio !== 'undefined' ? osuCurrentAudio : null;
            if (a) for (const ev of ['play', 'pause', 'ended', 'error']) a.addEventListener(ev, syncPlay);
            syncPlay();
        }));
        syncPlay();
        el.querySelectorAll('[data-dl]').forEach((b) => b.addEventListener('click', (e) => { if (typeof downloadBeatmapset === 'function') downloadBeatmapset(Number(b.dataset.dl), e); }));
        el.querySelectorAll('[data-tg]').forEach((b) => b.addEventListener('click', async (e) => {
            e.preventDefault(); e.stopPropagation();
            const [mode, g] = b.dataset.tg.split(':');
            S.tgroups = { ...(S.tgroups || {}), [mode]: g };
            const signedUp = S.mine && S.mine.modes && S.mine.modes[mode];
            if (!signedUp) { render(); return; }
            const u = authed();
            try {
                await getJSON('event-register', { method: 'POST', headers: { Authorization: `Bearer ${u.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ modes: [mode], groups: { [mode]: g } }) });
                S.mine = null; S.roster = null; S.group = g; await load();
            } catch (err) { const msg = document.getElementById('ev-signup-msg'); if (msg) { msg.className = 'ev-msg bad'; msg.textContent = err.message; } }
        }));
        el.querySelectorAll('[data-alt]').forEach((b) => b.addEventListener('click', async () => {
            const k = b.dataset.alt;
            if (S.altOpen === k) { S.altOpen = null; render(); return; }
            S.altOpen = k; S.altCode = null; render();
            try { S.altCode = (await altPost({ server: k, action: 'code' })).code; } catch (err) { S.altCode = null; S.altOpen = null; }
            render();
        }));
        el.querySelectorAll('[data-altrm]').forEach((b) => b.addEventListener('click', async () => {
            b.disabled = true;
            try { const r = await altPost({ server: b.dataset.altrm, action: 'remove' }); if (S.mine) S.mine.alts = r.alts; S.roster = null; } catch { /* shown as is */ }
            render();
        }));
        el.querySelectorAll('[data-altgo]').forEach((b) => b.addEventListener('click', async () => {
            const msg = document.getElementById('ev-alt-msg');
            const name = (document.getElementById('ev-altname') || {}).value || '';
            S.altName = name;
            b.disabled = true; msg.className = 'ev-msg'; msg.textContent = L('驗證中…', 'Checking…');
            try {
                const r = await altPost({ server: b.dataset.altgo, action: 'verify', name });
                if (S.mine) S.mine.alts = r.alts;
                S.altOpen = null; S.altName = ''; S.roster = null; render();
            } catch (err) { b.disabled = false; msg.className = 'ev-msg bad'; msg.textContent = err.message; }
        }));
        el.querySelectorAll('[data-join]').forEach((b) => b.addEventListener('click', () => { b.disabled = true; signup([b.dataset.join]); }));
        el.querySelectorAll('[data-leave]').forEach((b) => b.addEventListener('click', () => leave(b)));
        const su = el.querySelector('[data-signup]');
        if (su) su.addEventListener('click', () => signup());
        const drop = el.querySelector('[data-drop]');
        if (drop && !drop.classList.contains('off')) {
            drop.addEventListener('click', (e) => { if (!e.target.closest('button')) picker().click(); });
            // stopPropagation: the site's own "drop a replay anywhere to watch it" must not open the player too
            drop.addEventListener('dragover', (e) => { e.preventDefault(); e.stopPropagation(); drop.classList.add('over'); });
            drop.addEventListener('dragleave', () => drop.classList.remove('over'));
            drop.addEventListener('drop', (e) => { e.preventDefault(); e.stopPropagation(); drop.classList.remove('over'); handIn(e.dataTransfer.files); });
        }
    }

    /* 取消報名 (owner 2026-12-12): press twice (the first press asks). After sign-up closes there is no way back in. */
    const leaveBtn = (m) => `<button type="button" class="ev-mini ev-mleave" data-leave="${m.key}" data-label="${esc(L(`取消報名 ${m.label}`, `Withdraw from ${m.label}`))}">${L(`取消報名 ${m.label}`, `Withdraw from ${m.label}`)}</button>`;
    async function leave(b) {
        const mode = b.dataset.leave;
        if (!b.classList.contains('ask')) {
            const closed = !S.data.test && nowT() > signupEnd();
            b.classList.add('ask');
            b.textContent = closed ? L('確定？報名已截止，取消後就不能再報名了', 'Sure? Sign-up has closed: you cannot sign up again') : L('確定取消？再按一次', 'Sure? Press again to withdraw');
            clearTimeout(b._t); b._t = setTimeout(() => { b.classList.remove('ask'); b.textContent = b.dataset.label; }, 8000);
            return;
        }
        clearTimeout(b._t);
        const u = authed();
        b.disabled = true;
        const msg = () => document.getElementById('ev-signup-msg');
        try {
            await getJSON('event-register', { method: 'POST', headers: { Authorization: `Bearer ${u.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ withdraw: [mode] }) });
            S.mine = null; S.roster = null; S.group = null;
            await load();
            const m2 = msg(); if (m2) { m2.className = 'ev-msg ok'; m2.textContent = L('已取消報名', 'Withdrawn'); }
        } catch (err) {
            b.disabled = false;
            const m2 = msg(); if (m2) { m2.className = 'ev-msg bad'; m2.textContent = err.message; }
        }
    }

    async function signup(only) {
        const u = authed();
        const msg = document.getElementById('ev-signup-msg');
        const modes = Array.isArray(only) ? only : MODES.map((m) => m.key).filter((k) => !(S.mine && S.mine.modes && S.mine.modes[k]));
        if (!modes.length) { msg.className = 'ev-msg bad'; msg.textContent = L('請至少勾一個模式', 'Tick at least one mode'); return; }
        msg.className = 'ev-msg'; msg.textContent = L('報名中…', 'Signing up…');
        try {
            await getJSON('event-register', { method: 'POST', headers: { Authorization: `Bearer ${u.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ modes, groups: S.test ? S.tgroups || {} : undefined }) });
            S.mine = null; S.roster = null; S.group = null; S.mode = modes[0];
            await load();
            const m2 = document.getElementById('ev-signup-msg');
            if (m2) { m2.className = 'ev-msg ok'; m2.textContent = L('報名成功！', 'Signed up!'); }
        } catch (err) {
            msg.className = 'ev-msg bad'; msg.textContent = err.message;
            root().querySelectorAll('[data-join]').forEach((b) => { b.disabled = false; });
        }
    }

    let input = null;
    function picker() {
        if (input) return input;
        input = Object.assign(document.createElement('input'), { type: 'file', accept: '.osr', multiple: true, hidden: true });
        input.addEventListener('change', () => { handIn(input.files); input.value = ''; });
        document.body.append(input);
        return input;
    }

    // the replay engine, only once someone hands something in
    let engine = null;
    function loadEngine() {
        if (engine) return engine;
        const files = ['js/replay/lzma.js', 'js/replay/curves.js', 'js/replay/formats.js', 'js/replay/std.js', 'js/replay/taiko.js', 'js/replay/catch.js', 'js/replay/mania.js', 'js/event/game-judge.js', 'js/event/event-score.js'];
        const ready = { 'js/event/event-score.js': () => window.eventScore, 'js/event/game-judge.js': () => window.gameJudge };
        engine = files.reduce((p, src) => p.then(() => {
            if (document.querySelector(`script[src="${src}"]`) && (!ready[src] || ready[src]())) return null;
            return new Promise((ok, bad) => { const s = Object.assign(document.createElement('script'), { src }); s.onload = ok; s.onerror = () => bad(new Error(src)); document.head.append(s); });
        }), Promise.resolve());
        return engine;
    }

    function bytesToBase64(bytes) {
        let bin = '';
        for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        return btoa(bin);
    }

    async function scoreLocally(buf, pick) {
        await loadEngine();
        const replay = window.replayFormats.parseOsr(buf);
        // the map as osu! has it now when it is the version the replay was played on (the mirror can hold an
        // older version of an updated map); else the mirror's copy (netlify/functions/osu-file.js)
        let text = '';
        try {
            const r = await fetch(`/.netlify/functions/osu-file?b=${encodeURIComponent(pick.id)}`);
            const j = r.ok ? await r.json() : null;
            if (j && j.text && String(j.md5).toLowerCase() === String(replay.beatmapMd5 || '').toLowerCase()) text = j.text;
        } catch { /* the mirror below */ }
        if (!text) {
            const res = await fetch(`https://osu.direct/api/osu/${encodeURIComponent(pick.id)}`);
            text = res.ok ? await res.text() : '';
        }
        if (!text.includes('[HitObjects]')) throw new Error(L('下載不到這張圖的 .osu 檔', 'Could not download this map\u0027s .osu file'));
        const map = window.replayFormats.parseOsuFile(text);
        return { replay, r: window.eventScore.eventScoreOf(map, replay, pick && pick.slot) };
    }

    function dialog() {
        let dlg = document.getElementById('ev-dlg');
        if (dlg) return dlg;
        dlg = Object.assign(document.createElement('div'), { id: 'ev-dlg', className: 'ev-dlg' });
        dlg.innerHTML = `<div class="ev-dlg-box"><div class="ev-dlg-head"><b></b><span></span><button class="ev-dlg-x" aria-label="close">✕</button></div><div class="ev-uplist"></div></div>`;
        dlg.querySelector('.ev-dlg-x').onclick = () => dlg.classList.remove('on');
        dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.classList.remove('on'); });
        document.body.append(dlg);
        return dlg;
    }

    /* The event score worked out step by step, with this replay's own numbers, so a player can check it with a
       calculator (owner 2026-12-12, for the 練習回合). Numbers to 6 decimals: the last step may be 1 point off. */
    function formulaHtml(r, replay) {
        if (!r || !replay || r.accPow == null) return '';
        const mode = replay.mode, c = r.counts, g = r.gameCounts || {};
        const n6 = (v) => v.toFixed(6), n = (v) => fmt(v);
        const mfmt = (m) => { const t = m.toFixed(4).replace(/0+$/, ''); return t.split('.')[1].length < 2 ? m.toFixed(2) : t; };
        const LAB = [
            [['300', '300'], ['100', '100'], ['50', '50'], ['MISS', 'Miss']],
            [['300', '300'], ['100', '100'], ['MISS', 'Miss']],
            [['FRUIT', L('水果', 'Fruits')], ['DROP', L('大水滴', 'Drops')], ['TINY', L('小水滴', 'Droplets')], ['TINYMISS', L('漏接的小水滴', 'Missed droplets')], ['MISS', 'Miss']],
            [['MAX', 'MAX'], ['300', '300'], ['200', '200'], ['100', '100'], ['50', '50'], ['MISS', 'Miss']],
        ][mode];
        const judged = LAB.map(([k, lab]) => `<span>${lab} <b>${c[k] ?? 0}</b>${g[k] != null && g[k] !== (c[k] ?? 0) ? ` <small>(${L('遊戲', 'game')} ${g[k]})</small>` : ''}</span>`).join('')
            + (r.unscored ? ` <small>${L('（其中 {n} 個是連打和轉鼓的判定，ScoreV2 才有，不算分）', '({n} of them are drum roll and swell judgements, only in ScoreV2; they don’t count)').replace('{n}', r.unscored)}</small>` : '');
        const acc = [
            `(300×${c[300]} + 100×${c[100]} + 50×${c[50]}) ÷ (300×${r.objects})`,
            `(${(r.noteCounts || c)[300]} + ½×${(r.noteCounts || c)[100]}) ÷ ${r.objects}`,
            `(${c.FRUIT} + ${c.DROP} + ${c.TINY}) ÷ (${c.FRUIT} + ${c.DROP} + ${c.TINY} + ${c.TINYMISS} + ${c.MISS})`,
            `(${r.maxValue || 305}×${c.MAX} + 300×${c[300]} + 200×${c[200]} + 100×${c[100]} + 50×${c[50]}) ÷ (${r.maxValue || 305}×${r.objects})`,
        ][mode];
        // mania is osu!lazer's own scoring (owner 2026-12-20): 150,000 combo + 850,000 × accuracy^(2 + 2·accuracy)
        // taiko and catch too (owner 2026-12-21): taiko 250,000 + 750,000 × accuracy^3.6; catch's second part is the droplets
        const CM = r.comboMax || 700000, AM = r.accMax || 300000, tiny = r.tinyPart != null;
        const cp = CM * r.comboPart, ap = tiny ? AM * r.tinyPart : AM * r.accuracy ** r.accPow;
        const pow = r.accPow === 1 ? '' : mode === 3 ? `<sup>${n6(r.accPow)}</sup>` : `<sup>${r.accPow}</sup>`;
        const share = tiny ? n6(AM / 400000) : '';
        const mm = r.multMods.length ? `${r.multMods.map((k) => `${k} ${window.eventScore.multOf(k, replay.mode).toFixed(2)}`).join(' × ')} = ` : `${L('沒有加分的 mod', 'no scoring mods')} = `;
        return `<details class="ev-formula" open><summary>🧮 ${L('怎麼算出來的（可以自己核對）', 'How it was worked out (check it yourself)')}</summary>
          <div class="ev-fx-j">${L('判定（和遊戲一樣）', 'Judgements (same as the game)')}: ${judged}</div>
          <div class="ev-fx"><i>${L('準確率', 'Accuracy')}</i><span>${acc} = <b>${n6(r.accuracy)}</b> (${(r.accuracy * 100).toFixed(2)}%)</span></div>
          <div class="ev-fx"><i>${L('combo 分', 'Combo part')}</i><span>${fmt(CM)} × ${n6(r.comboPart)} = <b>${n(cp)}</b> <small>${L('（combo 比例：全連是 1，越早斷、斷越多次越低；最大 combo', '(combo share: 1 is a full combo, lower the earlier and more often you break; max combo')} ${r.maxCombo}）</small>${tiny ? ` <small>${L('（滿分 = 1,000,000 − 400,000 × 小水滴比例 {0}；小水滴比例 = 小水滴 ÷（小水滴＋水果），跟 osu!lazer 一樣）', '(at most 1,000,000 − 400,000 × droplet share {0}; droplet share = droplets ÷ (droplets + fruits), as in osu!lazer)').replace('{0}', share)}</small>` : ''}</span></div>
          ${tiny ? `<div class="ev-fx"><i>${L('小水滴分', 'Droplet part')}</i><span>${fmt(AM)} × ${n6(r.tinyPart)} = <b>${n(ap)}</b> <small>${L('（400,000 × 小水滴比例，乘上接到的小水滴 ÷ 全部小水滴）', '(400,000 × droplet share, times droplets caught ÷ all droplets)')}</small></span></div>`
            : `<div class="ev-fx"><i>${L('準確率分', 'Accuracy part')}</i><span>${fmt(AM)} × ${n6(r.accuracy)}${pow} = <b>${n(ap)}</b>${mode === 3 ? ` <small>${L('（次方 = 2 + 2 × 準確率，跟 osu!lazer 一樣）', '(power = 2 + 2 × accuracy, as in osu!lazer)')}</small>` : mode === 1 ? ` <small>${L('（跟 osu!lazer 一樣）', '(as in osu!lazer)')}</small>` : ''}</span></div>`}
          <div class="ev-fx"><i>${L('mod 倍率', 'Mods')}</i><span>${mm}<b>×${mfmt(r.multiplier)}</b></span></div>
          <div class="ev-fx ev-fx-sum"><i>${L('活動分數', 'Event score')}</i><span>(${n(cp)} + ${n(ap)}) × ${mfmt(r.multiplier)} = <b>${n(r.score)}</b></span></div>
          <div class="ev-fx-note">${L('數字只顯示到小數 6 位，自己算最後可能差 1 分。判定數跟遊戲不一樣的話，站長會看重播確認。', 'Numbers are shown to 6 decimals, so your own sum may be off by 1. If the judgement counts differ from the game, the owner checks the replay.')}</div>
        </details>`;
    }

    function card(x) {
        if (x.wait) return `<div class="ev-up wait"><b>${esc(x.file.name)}</b><div style="color:var(--text-faint)">${x.wait}</div></div>`;
        const top = x.pick ? `<div class="ev-up-top"><img src="https://assets.ppy.sh/beatmaps/${x.pick.setId}/covers/list@2x.jpg" alt=""><div class="ev-up-title"><b>${esc(x.pick.title)}</b> [${esc(x.pick.version)}]<div style="color:var(--text-faint);font-size:12px">${esc(x.pick.slot)} · ${x.replay && x.replay.lazer ? 'osu!lazer' : 'osu!stable'}</div></div>
            ${x.r ? `<div class="ev-up-scores"><div class="ev-up-ev"><b>${fmt(x.r.score)}</b><i>${L('活動分數', 'Event score')}</i></div><div class="ev-up-game"><b>${fmt(x.replay.score)}</b><i>${L('遊戲裡的分數（只供參考）', 'Game score (for reference)')}</i></div></div>` : ''}</div>` : `<b>${esc(x.file.name)}</b>`;
        const rows = x.r ? `<div class="ev-up-rows"><div><i>${L('最大 combo', 'Max combo')}</i>${x.r.maxCombo} · ${L('遊戲裡', 'game')} ${x.replay.maxCombo}</div><div><i>${L('準確率', 'Accuracy')}</i>${(x.r.accuracy * 100).toFixed(2)}% · mod ×${x.r.multiplier.toFixed(2)}</div></div>` : '';
        const res = x.error ? `<div class="ev-up-res bad">✗ ${esc(x.error)}</div>` : x.ok ? `<div class="ev-up-res ok">✓ ${x.again ? L('這份重播之前交過了', 'Already handed in') : L('已交出', 'Handed in')}${x.r && x.r.mismatch > 0.02 ? ` · ${L('判定跟遊戲差比較多，站長會看重播確認', 'Judged differently from the game in places; the owner will check the replay')}` : ''}</div>` : '';
        return `<div class="ev-up ${x.error ? 'bad' : ''}">${top}${rows}${formulaHtml(x.r, x.replay)}${res}</div>`;
    }

    /* 🧮 on a score in the pool: the formula of the best replay, however it was handed in (website, app, Discord);
       the replay comes back from the server (owner 2026-12-12) */
    async function showFormula(md5, pid, one = false) {
        const u = authed();
        if (!u) return;
        const pick = (S.data.pool || []).flat().find((p) => p && p.id === pid);
        const dlg = dialog();
        dlg.querySelector('.ev-dlg-head b').textContent = L('活動分數的算式', 'How the event score was worked out');
        dlg.querySelector('.ev-dlg-head span').textContent = one ? L('你剛交的這一次。網站讀重播檔、用活動的公式重新算，每一步都有數字。', 'The play you just handed in. The site reads the replay and works it out with the event formula, every step with its numbers.') : L('你在這張圖最好的一次。網站讀重播檔、用活動的公式重新算，每一步都有數字。', 'Your best play on this map. The site reads the replay and works it out with the event formula, every step with its numbers.');
        dlg.classList.add('on');
        const list = dlg.querySelector('.ev-uplist');
        const x = { file: { name: pick ? `${pick.title} [${pick.version}]` : '' }, wait: L('讀取重播、重新判定中…', 'Reading and judging the replay…') };
        list.innerHTML = card(x);
        try {
            const { osr } = await getJSON(withTest(`event-submit?osr=${md5}`), { headers: { Authorization: `Bearer ${u.token}` } });
            const bin = atob(osr), buf = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
            const { replay, r } = await scoreLocally(buf.buffer, pick);
            Object.assign(x, { wait: null, pick, replay, r });
        } catch (err) {
            Object.assign(x, { wait: null, error: err.message || String(err) });
        }
        list.innerHTML = card(x);
    }

    async function handIn(fileList) {
        const u = authed();
        const files = [...fileList].filter((f) => /\.osr$/i.test(f.name));
        if (!files.length || !u) return;
        if (S.sim) { simNote(L('模擬模式不會交成績：這裡的成績都是假的。回到正式活動或測試回合再交。', 'The simulation does not hand anything in: its scores are made up. Go back to the real event or the test round to hand in.')); return; }
        const dlg = dialog();
        dlg.querySelector('.ev-dlg-head b').textContent = L('交成績', 'Hand in');
        dlg.querySelector('.ev-dlg-head span').textContent = L('活動分數是網站讀重播檔、用活動統一的公式重新算的，不是你遊戲裡（本機）的分數。遊戲裡的分數只放著給你對照。', 'The event score is worked out from your replay with the event formula; it is not your in-game score, which is shown only for comparison.');
        dlg.classList.add('on');
        const list = dlg.querySelector('.ev-uplist');
        const items = files.map((file) => ({ file, wait: L('等待中…', 'Waiting…') }));
        const draw = () => { list.innerHTML = items.map(card).join(''); };
        draw();
        const picks = (S.data.pool || []).flat();
        for (const x of items) {
            x.wait = L('讀取重播、重新判定中…', 'Reading and judging the replay…');
            draw();
            try {
                const buf = new Uint8Array(await x.file.arrayBuffer());
                // the map, from the pool of any mode / group shown so far (the server checks it properly)
                let header = null;
                try { await loadEngine(); header = window.replayFormats.parseOsr(buf.buffer.slice(0)); } catch { throw new Error(L('這不是 osu! 的重播檔（.osr），或檔案壞掉了', 'This is not an osu! replay (.osr), or it is damaged')); }
                /* the connection can drop on the way (no answer at all: "Failed to fetch"; Osu-Player from Russia,
                   2026-12-19, 4 times in a row, then fine): tried again twice, then said plainly with a way round it */
                const body = bytesToBase64(buf);
                let resp = null;
                for (const wait of [0, 1500, 4000]) {
                    if (wait) { x.wait = L('連線中斷了，重新上傳中…', 'The connection dropped; uploading again…'); draw(); await new Promise((ok) => setTimeout(ok, wait)); }
                    try { resp = await fetch(API + withTest('event-submit'), { method: 'POST', headers: { Authorization: `Bearer ${u.token}`, 'Content-Type': 'text/plain' }, body }); break; } catch { /* no answer: again */ }
                }
                if (!resp) throw new Error(L('連線中斷了，重播沒有送到網站（不是重播檔的問題）。請再交一次；一直失敗的話，可以在 Discord 用 /submit 交這個重播檔。', 'The connection dropped and the replay did not reach the site (nothing is wrong with the replay). Please hand it in again; if it keeps failing, hand the replay file in on Discord with /submit.'));
                const data = await resp.json().catch(() => ({}));
                x.replay = header;
                x.pick = data.sub ? picks.find((p) => p.id === data.sub.beatmapId) || { id: data.sub.beatmapId, setId: 0, title: `#${data.sub.beatmapId}`, version: '', slot: data.sub.slot } : null;
                if (!resp.ok) { x.error = errText(data, resp.status); x.wait = null; draw(); continue; }
                x.ok = true; x.again = !!data.again;
                try {
                    const { r } = await scoreLocally(buf.buffer.slice(0), x.pick);
                    x.r = r;
                    const loc = localScores();
                    loc[data.sub.replayMd5] = r.score;
                    localStorage.setItem(LOCAL_KEY, JSON.stringify(loc));
                } catch (err) { console.warn('[event] local score', err); }
            } catch (err) {
                x.error = err.message || String(err);
            }
            x.wait = null;
            draw();
        }
        S.mine = null;
        load();
    }

    /* ---------- desktop app: hand in by itself (owner 2026-12-10: on by default, every play) ----------
       The app sees each replay osu! saves (and lazer's scores). A replay of a map in this round's pool for the
       visitor's own mode and group, played by them during the round, is sent to event-submit as if dropped here.
       Every play goes in: only the best one counts, and which is best is known only after the event formula.
       Checked when the site opens (plays made while the app was closed), when osu! saves a replay and when lazer
       changes. Keys already sent (or refused for good) are remembered, so each replay is sent once. */
    const AUTO_KEY = 'hanabi-event-auto'; // '0' = off
    const autoOn = () => { try { return localStorage.getItem(AUTO_KEY) !== '0'; } catch { return true; } };
    const DONE_KEY = 'hanabi-event-auto-done'; // season -> [replay keys]
    const doneOf = () => { try { return JSON.parse(localStorage.getItem(DONE_KEY)) || {}; } catch { return {}; } };
    function markDone(season, key) {
        const all = doneOf(); const l = all[season] || (all[season] = []);
        if (!l.includes(key)) l.push(key);
        if (l.length > 3000) l.splice(0, l.length - 3000);
        try { localStorage.setItem(DONE_KEY, JSON.stringify(all)); } catch { /* full */ }
    }
    let autoBusy = false, autoAgain = false;
    async function autoScan() {
        const D = window.osuDesktop;
        const u = authed();
        if (!D || !D.replays || !u || !autoOn()) return;
        if (autoBusy) { autoAgain = true; return; }
        autoBusy = true;
        try {
            for (const test of isOwner() || S.practice ? [false, true] : [false]) await autoSeason(D, u, test);
        } catch (err) { console.warn('[event] auto hand-in', err); }
        autoBusy = false;
        if (autoAgain) { autoAgain = false; autoScan(); }
    }
    async function autoSeason(D, u, test) {
        const q = (path) => `${API}${path}${test ? (path.includes('?') ? '&test' : '?test') : ''}`;
        const auth = { headers: { Authorization: `Bearer ${u.token}` } };
        const mine = await (await fetch(q('event-submit?me'), auth)).json().catch(() => null);
        const modes = mine && mine.me && mine.me.modes;
        if (!mine || !mine.round || !modes) return; // no round open, or not signed up
        // this round's maps for each signed-up mode (the group it really plays in, after any merge)
        const want = new Map(); // map md5 -> { mode index, pick }
        const elsewhere = new Map(); // the other group's maps (not merged): md5 -> { mode index, pick, group, mine }
        let win = null;
        for (const [i, m] of MODES.entries()) {
            const reg = modes[m.key];
            if (!reg) continue;
            let d = await (await fetch(q(`event-results?mode=${m.key}&group=${reg.group}`), auth)).json();
            const g = d.mergedInto && d.mergedInto[reg.group];
            if (g && g !== reg.group) d = await (await fetch(q(`event-results?mode=${m.key}&group=${g}`), auth)).json();
            const from = d.start + (mine.round - 1) * d.roundDays * 86400000;
            win = { from, to: from + d.roundDays * 86400000 - 1 };
            for (const p of (d.pool && d.pool[mine.round - 1]) || []) if (p.md5) want.set(p.md5, { mode: i, pick: p });
            const play = g || reg.group, other = play === 'A' ? 'B' : 'A';
            if (d.mergedInto && d.mergedInto[other] === other) {
                const o = await (await fetch(q(`event-results?mode=${m.key}&group=${other}`), auth)).json().catch(() => null);
                for (const p of (o && o.pool && o.pool[mine.round - 1]) || []) if (p.md5) elsewhere.set(p.md5, { mode: i, pick: p, group: other, mine: play });
            }
        }
        if (!want.size || !win) return;
        const season = mine.season;
        const done = new Set(doneOf()[season] || []);
        const names = [u.username, ...Object.values(mine.me.alts || {}).map((a) => a.name)].map((n) => String(n || '').toLowerCase());
        const rows = (await D.replays()).filter((r) => r && r[0] && !done.has(r[0]) && want.has(r[2]) && want.get(r[2]).mode === r[1]
            && names.includes(String(r[3] || '').toLowerCase()) && r[14] >= win.from && r[14] <= win.to)
            .sort((a, b) => a[14] - b[14]);
        for (const row of rows) {
            const pick = want.get(row[2]).pick;
            let buf;
            try { buf = new Uint8Array(await (await fetch(D.replayUrl(row[0]))).arrayBuffer()); } catch { continue; } // still being written: next time
            const resp = await fetch(q('event-submit'), { method: 'POST', headers: { ...auth.headers, 'Content-Type': 'text/plain' }, body: bytesToBase64(buf) });
            const data = await resp.json().catch(() => ({}));
            const title = `${pick.title} [${pick.version}]`;
            if (resp.ok) {
                markDone(season, row[0]);
                if (data.again) continue;
                let score = null;
                try { const { r } = await scoreLocally(buf.buffer.slice(0), pick); score = r.score; const loc = localScores(); loc[data.sub.replayMd5] = score; localStorage.setItem(LOCAL_KEY, JSON.stringify(loc)); } catch { /* shown after the hourly scoring */ }
                autoToast(true, title, `${score != null ? L(`活動分數約 ${fmt(score)}`, `event score about ${fmt(score)}`) + ' · ' : ''}${L('圖池裡分數旁邊的 🧮 算式 可以看怎麼算的', 'the 🧮 Formula button by the score in the pool shows how')}`, test);
            } else if (resp.status >= 400 && resp.status < 500 && resp.status !== 401 && resp.status !== 429) {
                markDone(season, row[0]); // refused for good (wrong mods, not in the round …): say why once
                autoToast(false, title, errText(data, resp.status), test);
            }
        }
        if (rows.length && root() && S.test === test) { S.mine = null; load(); }
        // a play of the other group's map: it can't count, say so once (not marked done: in the test round the
        // owner may switch group, and then it is handed in)
        const all = doneOf(), wk = `${season}:warned`, warned = new Set(all[wk] || []);
        for (const r of (await D.replays())) {
            const x = r && r[0] && !warned.has(r[0]) && !done.has(r[0]) && elsewhere.get(r[2]);
            if (!x || x.mode !== r[1] || String(r[3] || '').toLowerCase() !== name || !(r[14] >= win.from && r[14] <= win.to)) continue;
            warned.add(r[0]);
            const mk = MODES[x.mode].key;
            autoToast(false, `${x.pick.title} [${x.pick.version}]`, L(`這張是 ${groupName(mk, x.group)}組的圖，你在 ${groupName(mk, x.mine)}組，不會算分。請打你這一組的圖池`, `This map is in the ${groupName(mk, x.group)} group's pool; you are in ${groupName(mk, x.mine)}, so it does not count. Play your own group's pool`), test);
        }
        if (warned.size !== (all[wk] || []).length) { all[wk] = [...warned].slice(-3000); try { localStorage.setItem(DONE_KEY, JSON.stringify(all)); } catch { /* full */ } }
    }
    function autoToast(ok, title, line, test) {
        document.querySelector('.ev-autotoast')?.remove();
        const t = document.createElement('div');
        t.className = `ev-autotoast ${ok ? 'ok' : 'bad'}`;
        t.setAttribute('role', 'status');
        t.innerHTML = `<small>${test ? '🧪 ' : ''}${ok ? L('已自動交到活動', 'Handed in to the event') : L('沒有交到活動', 'Not handed in to the event')}</small><b>${esc(title)}</b>${line ? `<small>${esc(line)}</small>` : ''}<button type="button" aria-label="×">×</button>`;
        document.body.append(t);
        t.querySelector('button').addEventListener('click', () => t.remove());
        setTimeout(() => t.remove(), ok ? 12000 : 30000);
    }
    if (window.osuDesktop) {
        const D = window.osuDesktop;
        // a little after the site has opened (the opening intro, the app's first reads), then on each new play
        setTimeout(autoScan, 8000);
        if (D.onNewReplay) D.onNewReplay(() => setTimeout(autoScan, 1500));
        if (D.onLazerChange) D.onLazerChange(() => setTimeout(autoScan, 1500));
    }
    function autoSwitch() {
        // in a browser: hand-in stays by hand; the app (no public download yet) will do it by itself
        if (!window.osuDesktop && APP_OUT) return `<div class="ev-auto ev-auto-web"><span>⚡ ${L('用 <b>Hanabi 桌面 App</b>（Windows）打完圖池的圖會自動交，不用自己上傳。用網頁手動交的成績算法完全一樣。', 'With the <b>Hanabi desktop app</b> (Windows), your plays of the pool are handed in by themselves, no uploading. Replays handed in on the website count exactly the same.')}</span>
            <a class="ev-btn pink" href="${APP_URL}">⬇ ${L('下載 App', 'Download the app')}</a>
            <small>${L('還沒有數位簽章，第一次安裝時 Windows 可能會顯示「Windows 已保護您的電腦」：按「其他資訊」→「仍要執行」。', 'Not code-signed yet: on first install Windows may say "Windows protected your PC". Click "More info", then "Run anyway".')}</small></div>`;
        if (!window.osuDesktop) return `<div class="ev-auto ev-auto-web">⚡ ${L('即將推出 Hanabi 桌面 App（Windows）：打完圖池的圖會自動交，不用自己上傳。推出後會在這裡放下載連結；用網頁手動交的成績算法完全一樣。', 'A Hanabi desktop app (Windows) is coming: it hands in your plays of the pool by itself, no uploading. The download link will be here; replays handed in on the website count exactly the same.')}</div>`;
        return `<label class="ev-auto"><input type="checkbox" data-auto ${autoOn() ? 'checked' : ''}> ⚡ ${L('自動交：在 App 裡打完本輪圖池的圖，會自動交出（每一次都交，只算最好的一次）', 'Auto hand-in: in the app, every play of this round\u0027s maps is handed in by itself (only your best counts)')}</label>`;
    }

    // on this page, a replay dropped anywhere is handed in (when hand-in is open), not played:
    // capture phase, so the site's own "drop a replay to watch it" (js/replay/player.js) never sees it
    document.addEventListener('drop', (e) => {
        const page = document.getElementById('page-event');
        const zone = root() && root().querySelector('[data-drop]:not(.off)');
        const files = e.dataTransfer && [...(e.dataTransfer.files || [])].filter((f) => /\.osr$/i.test(f.name));
        if (!page || page.style.display === 'none' || !zone || !files || !files.length) return;
        e.preventDefault(); e.stopPropagation();
        zone.classList.remove('over');
        handIn(files);
    }, true);

    window.ensureEventPage = function ensureEventPage() {
        if (!root()) return;
        if (S.wantTest) { S.wantTest = false; S.test = true; } // not allowed any more: load() goes back to the real event
        if (S.view === 'review' && !isOwner()) S.view = 'info';
        if (isOwner() && !RV.data) loadReview();
        if (!S.data && !S.loading) { render(); load(); } else render();
        if (!FB.status || FB.as !== ((authed() || {}).id || null)) fbLoad();
        clearInterval(S.timer);
        // countdowns tick every second without redrawing (a redraw would drop ticked boxes);
        // when one reaches zero (sign-up closes, a round opens or closes) the page reloads its data
        S.timer = setInterval(() => {
            if (!root() || document.getElementById('page-event')?.style.display === 'none') return;
            let due = false;
            root().querySelectorAll('[data-left]').forEach((x) => { const t = Number(x.dataset.left); if (nowT() >= t) due = true; x.textContent = left(t); });
            if (due && !S.loading) load();
        }, 1000);
    };
    // a language switch redraws (js/i18n.js calls refreshDynamicContent)
    // a language change: the simulation's made-up data carries words (the stand-in's name), so it is made again
    window.refreshEventPage = () => {
        if (!S.data) return;
        if (S.sim && drawnLang !== LANG()) { load(); return; }
        render();
    };
})();
