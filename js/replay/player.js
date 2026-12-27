/* ===== Replay player: full-screen view, loading, playback =====
   openReplayViewer() covers the page; drop or pick an .osr (or drop one
   anywhere on the page). Loading:
     .osr -> beatmap by its MD5 (osu! API get_beatmaps h=, via our proxy)
          -> the set's .osz from osu.direct (it allows cross-site reads)
          -> unzip in the browser -> the .osu, audio and background
          -> prepare (judgements etc.) -> play.
   Layout, after mania-tracker's theatre view: the canvas fills the screen
   (background, centred stage); live accuracy top-left, live judgement
   counts + UR top-right, misses per hand on the left, and along the
   bottom the timeline and an info bar (player, map, final result, play
   controls; scroll speed, background dim and skin under ⚙).
   The audio element is the clock: its currentTime is song time whatever the
   playback rate (DT/HT), so drawing just follows it.
   osu!mania for now; text in every site language via js/replay/strings.js. */
(function () {
    const L = (zh) => (window.replayText ? window.replayText(zh) : zh); // js/replay/strings.js
    const JUDGES = ['MAX', '300', '200', '100', '50', 'MISS'];
    /* each replay judged as its own game judged it (stable, stable ScoreV2, lazer: js/event/game-judge.js align),
       so the judgements shown, the running counts and the accuracy follow the game and end on its own numbers
       (owner 2026-12-19). Without game-judge.js, or if it fails, the player's own judging stays. */
    const prepareAligned = (M, map, replay) => {
        const prep = M.prepare(map, replay);
        try { if (window.gameJudge && window.gameJudge.align) prep.aligned = window.gameJudge.align(map, replay, prep); } catch (err) {
            console.warn('[replay] align', err);
            try { if (prep.retotal) prep.retotal(); } catch { /* keep */ }
        }
        return prep;
    };
    /* What differs between modes: how to prepare and draw, the judgement
       names (and what to call them), the replay's own counts, accuracy,
       the skin part, and the map numbers on the info card. */
    const MODES = {
        0: {
            judges: ['300', '100', '50', 'MISS'],
            labels: {},
            colors: () => window.replayStd.JUDGE_COLOR,
            // a lazer score's accuracy as osu! shows it (slider ticks and ends count; js/replay/formats.js)
            record: (r) => ({ 300: r.n300, 100: r.n100, 50: r.n50, MISS: r.nMiss, lazerAcc: r.lazerAcc }),
            acc: (c) => { if (c.lazerAcc != null) return c.lazerAcc; const n = c[300] + c[100] + c[50] + c.MISS; return n ? (300 * c[300] + 100 * c[100] + 50 * c[50]) / (300 * n) : 1; },
            prepare: (map, replay) => window.replayStd.prepareStd(map, replay),
            draw: (ctx, view, prep, t) => window.replayStd.drawStd(ctx, view, prep, t),
            skin: (skin) => skin.forStd(),
            stats: (map, prep) => [['CS', num1(prep.diff.cs)], ['AR', num1(prep.diff.ar)], ['OD', num1(prep.diff.od)], ['HP', num1(prep.diff.hp)]],
            // osu!stable: by the share of 300s, 50s and misses
            rank: (c) => {
                const n = c[300] + c[100] + c[50] + c.MISS, r3 = n ? c[300] / n : 1, r5 = n ? c[50] / n : 0, clean = c.MISS === 0;
                return r3 >= 1 ? 'SS' : r3 > 0.9 && r5 <= 0.01 && clean ? 'S' : (r3 > 0.8 && clean) || r3 > 0.9 ? 'A' : (r3 > 0.7 && clean) || r3 > 0.8 ? 'B' : r3 > 0.6 ? 'C' : 'D';
            },
            ur: true,
            scroll: false, hands: false,
        },
        3: {
            judges: ['MAX', '300', '200', '100', '50', 'MISS'],
            labels: {},
            colors: () => window.replayMania.JUDGE_COLOR,
            // a lazer score's accuracy as osu! shows it (a MAX counts 305; js/replay/formats.js); stable with ScoreV2
            // also counts a MAX as 305 out of 305 (osu! wiki, Accuracy), without it 300 out of 300
            record: (r) => ({ MAX: r.nGeki, 300: r.n300, 200: r.nKatu, 100: r.n100, 50: r.n50, MISS: r.nMiss, lazerAcc: r.lazerAcc, v2: (r.version || 0) < 30000000 && !!((r.mods >>> 0) & (1 << 29)) }),
            acc: (c) => { if (c.lazerAcc != null) return c.lazerAcc; const top = c.v2 ? 305 : 300; const n = c.MAX + c[300] + c[200] + c[100] + c[50] + c.MISS; return n ? (top * c.MAX + 300 * c[300] + 200 * c[200] + 100 * c[100] + 50 * c[50]) / (top * n) : 1; },
            prepare: (map, replay) => window.replayMania.prepareMania(map, replay),
            draw: (ctx, view, prep, t) => window.replayMania.drawMania(ctx, view, prep, t),
            skin: (skin, prep) => skin.forKeys(prep.keys),
            stats: (map, prep) => [['Keys', `${prep.keys}K`], ['OD', num1(map.od)], ['HP', num1(map.hp)]],
            rank: (c, acc) => (acc >= 1 ? 'SS' : acc > 0.95 ? 'S' : acc > 0.9 ? 'A' : acc > 0.8 ? 'B' : acc > 0.7 ? 'C' : 'D'),
            ur: true,
            scroll: true, hands: true,
        },
        2: {
            judges: ['FRUIT', 'DROP', 'TINY', 'TINYMISS', 'MISS'],
            labels: { FRUIT: '水果', DROP: '大水滴', TINY: '小水滴', TINYMISS: '漏小水滴', MISS: 'MISS' },
            colors: () => window.replayCatch.JUDGE_COLOR,
            record: (r) => ({ FRUIT: r.n300, DROP: r.n100, TINY: r.n50, TINYMISS: r.nKatu, MISS: r.nMiss }),
            acc: (c) => { const hit = c.FRUIT + c.DROP + c.TINY; const n = hit + c.TINYMISS + c.MISS; return n ? hit / n : 1; },
            prepare: (map, replay) => window.replayCatch.prepareCatch(map, replay),
            draw: (ctx, view, prep, t) => window.replayCatch.drawCatch(ctx, view, prep, t),
            skin: (skin) => skin.forCatch(),
            stats: (map, prep) => [['CS', num1(prep.diff.cs)], ['AR', num1(prep.diff.ar)], ['OD', num1(prep.diff.od)], ['HP', num1(prep.diff.hp)]],
            rank: (c, acc) => (acc >= 1 ? 'SS' : acc > 0.98 ? 'S' : acc > 0.94 ? 'A' : acc > 0.9 ? 'B' : acc > 0.85 ? 'C' : 'D'),
            ur: false,
            scroll: false, hands: false,
        },
        1: {
            judges: ['300', '100', 'MISS'],
            labels: {},
            colors: () => window.replayTaiko.JUDGE_COLOR,
            record: (r) => ({ 300: r.n300, 100: r.n100, MISS: r.nMiss }),
            acc: (c) => { const n = c[300] + c[100] + c.MISS; return n ? (c[300] + 0.5 * c[100]) / n : 1; },
            prepare: (map, replay) => window.replayTaiko.prepareTaiko(map, replay),
            draw: (ctx, view, prep, t) => window.replayTaiko.drawTaiko(ctx, view, prep, t),
            skin: (skin) => skin.forTaiko(),
            stats: (map, prep) => [['OD', num1(prep.diff.od)], ['HP', num1(prep.diff.hp)], ['SV', num1(map.sliderMultiplier || 1.4)]],
            // osu!stable's taiko ranks go by the share of 300s and misses
            rank: (c) => {
                const n = c[300] + c[100] + c.MISS, r3 = n ? c[300] / n : 1, clean = c.MISS === 0;
                return r3 >= 1 ? 'SS' : r3 > 0.9 && clean ? 'S' : (r3 > 0.8 && clean) || r3 > 0.9 ? 'A' : (r3 > 0.7 && clean) || r3 > 0.8 ? 'B' : r3 > 0.6 ? 'C' : 'D';
            },
            ur: true,
            scroll: false, hands: false,
        },
    };
    let root = null;
    let session = null; // { audio, raf, urls[], prep, map, replay, view, ro }
    let currentOsr = null; // the loaded replay's own bytes, for 🔗 分享
    let startAt = 0; // a shared link's start time (ms), taken when the music is ready
    const savedSkins = {}; // by mode; undefined = not looked up yet, null = none

    /* the visitor's choices, kept in this browser */
    const PREFS_KEY = 'osu_replay_prefs_v1';
    const prefs = { volume: 0.5, muted: false, music: 1, fx: 0.84, cursorScale: 1, meterScale: 1, scroll: 24, dim: 0.75, cmpSound: 'a', hud: 'custom' };
    try { Object.assign(prefs, JSON.parse(localStorage.getItem(PREFS_KEY)) || {}); } catch { /* defaults */ }
    // 2026-12-15 the volume sliders became squared (earVol): a saved volume moves to its square root once,
    // so the visitor hears the same loudness as before
    if (!prefs.volCurve2) {
        if (localStorage.getItem(PREFS_KEY)) for (const k of ['volume', 'music', 'fx']) prefs[k] = Math.round(Math.sqrt(Math.max(0, Math.min(1, Number(prefs[k]) || 0))) * 100) / 100;
        prefs.volCurve2 = 1;
        try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* per-device nicety */ }
    }
    // 資訊模式 was removed (user 2026-12-04): its viewers get 自訂, which shows the same song / player / judgements / pp
    if (prefs.hud !== 'game') prefs.hud = 'custom';
    // the custom view's designed looks (js/replay/hud.js PRESETS with a look), for the start card's picker
    const HUD_LOOKS = [['直播風', 'none', '#94a3b8', '#334155'], ['霓虹', 'neon', '#38e8ff', '#0a0c1e'], ['粗體轉播', 'bold', '#ffd23f', '#0a0a0d'], ['柔光', 'soft', '#f9a8d4', '#93c5fd'],
        ['復古街機', 'arcade', '#7cff6b', '#0d0221'], ['極簡線條', 'line', '#ffffff', '#6b7280'], ['漫畫普普', 'pop', '#ff4d6d', '#ffd60a'], ['和風', 'wa', '#d94a38', '#22304d'],
        ['賽博龐克', 'cyber', '#fcee0a', '#00f0ff'], ['終端機', 'term', '#33ff66', '#001a06'], ['蒸氣波', 'vapor', '#ff71ce', '#01cdfe']];
    const hudLookNow = (mode) => {
        try { const st = JSON.parse(localStorage.getItem('hd-layouts-v1-mode' + (mode | 0))); const th = st && st.layouts && st.layouts[st.cur || 0] && st.layouts[st.cur || 0].theme;
            return (HUD_LOOKS.find((x) => x[1] === (th || 'none')) || HUD_LOOKS[0])[0]; } catch { return HUD_LOOKS[0][0]; }
    };
    let prefsKept = null; // this browser's own choices while a Discord recording uses the synced ones (below)
    const savePrefs = () => { try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefsKept ? { ...prefs, ...prefsKept } : prefs)); } catch { /* per-device nicety */ } };
    /* render-job.js: record with the settings synced to Discord (the border, the dim, the cursor's size, the volumes…), not
       with what this browser holds (2026-12-27: a border switched off in the app was in a video recorded in Chrome). Call it
       before the replay loads; null puts this browser's own back. Nothing of it is saved here. */
    window.replayUsePrefs = (p) => {
        if (prefsKept) { for (const [k, v] of Object.entries(prefsKept)) { if (v === undefined) delete prefs[k]; else prefs[k] = v; } prefsKept = null; }
        if (!p) return;
        prefsKept = {};
        for (const [k, v] of Object.entries(p)) if (v != null) { prefsKept[k] = prefs[k]; prefs[k] = v; }
    };
    const RATES = [0.5, 0.75, 1, 1.25, 1.5, 2];

    const esc = (s) => (typeof escHtml === 'function' ? escHtml(String(s)) : String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`));
    // before the music (the lead-in) the time reads -0:02, as in the game
    /* osu!taiko's health, as the game keeps it (lazer's TaikoHealthProcessor, after
       stable): it starts EMPTY and fills as notes are hit. A great adds 2, an ok 1.1,
       both divided by (number of notes × range(HP, 0.5, 0.75, 0.98)); a miss takes
       range(HP, 0.0018, 0.0075, 0.012). So a clean play fills it about a third of the
       way through, and misses barely dent it. events: [{ jt, result }] */
    const diffRange = (d, lo, mid, hi) => (d > 5 ? mid + ((hi - mid) * (d - 5)) / 5 : d < 5 ? mid - ((mid - lo) * (5 - d)) / 5 : mid);
    /* osu!stable's countdown before the first object (stable's Player.InitializeCountdown, as
       reimplemented in sundeiii/reprise-lazer's StableCountdownOverlay): when "go" comes and how
       long one count is, or null (no countdown, taiko, or no room for its four counts).
       [General] Countdown: 1 normal, 2 half speed, 3 double; CountdownOffset: beats earlier. */
    function countdownTiming(map, mode) {
        const type = Number(map.general && map.general.Countdown);
        if (!type || mode === 1 || !map.objects.length) return null;
        let firstCircle = map.objects[0].time;
        const red = map.timing.filter((tp) => tp.uninherited && tp.beatLength > 0);
        const redAt = (t) => { let r = red[0]; for (const tp of red) { if (tp.time > t) break; r = tp; } return r; };
        // stable's BeatLengthAt: the red line's beat, times 1 / slider velocity of a green line after it
        const beatAt = (t) => {
            const r = redAt(t);
            if (!r) return 0;
            let g = null;
            for (const tp of map.timing) { if (tp.time > t) break; if (!tp.uninherited && tp.time >= r.time) g = tp; }
            let b = r.beatLength;
            if (g && g.beatLength < 0) { const sv = -100 / g.beatLength; if (sv > 0 && sv !== 1) b *= Math.min(10, Math.max(0.1, 1 / sv)); }
            return b;
        };
        const tp = redAt(firstCircle);
        if (!tp) return null;
        const offset = tp.time;
        let beatOriginal = beatAt(firstCircle);
        if (!(beatOriginal > 0)) beatOriginal = beatAt(0);
        if (!(beatOriginal > 0)) return null;
        let go = offset - 5;
        let beat = beatOriginal;
        if (beat <= 333) beat *= 2; // too fast: twice as long
        if (type === 3) beat /= 2; else if (type === 2) beat *= 2;
        firstCircle -= beat * (Number(map.general.CountdownOffset) || 0);
        if (go >= firstCircle) while (go > firstCircle - beat) go -= beat;
        let divisor = 1;
        while (go < firstCircle - beat / divisor) {
            go += beat;
            const at = (((go - offset) / beatOriginal) % 4 + 4) % 4;
            divisor = at > 1.5 && at < 3.5 ? 2 : 1;
        }
        go -= beat;
        if (go - 4 * beat <= 0) return null;
        return { go: Math.trunc(go), beat: Math.trunc(beat) };
    }

    /* taiko's health (osu!lazer TaikoHealthProcessor + AccumulatingHealthProcessor + TaikoJudgement / TaikoSwellJudgement,
       read 2026-12-20): it starts EMPTY, never drains with time and only decides at the end (pass at half or more).
       m = 1 / (3 · hits · range(HP, 0.5, 0.75, 0.98)); great +3m, ok +1.1m, miss −range(HP, 0.0018, 0.0075, 0.012),
       a swell not finished −0.65 of that; drum roll ticks and the strong bonus give nothing */
    function taikoLife(events, hpDiff, swells = []) {
        const n = Math.max(1, events.length);
        const m = 1 / (3 * n * diffRange(hpDiff, 0.5, 0.75, 0.98));
        const down = diffRange(hpDiff, 0.0018, 0.0075, 0.012);
        const steps = events.map((e) => ({ t: e.jt, d: e.result === '300' ? 3 * m : e.result === '100' ? 1.1 * m : -down }));
        for (const s of swells) if (!s.done) steps.push({ t: s.end, d: -0.65 * down });
        steps.sort((a, b) => a.t - b.t);
        let hp = 0;
        const out = [{ t: steps.length ? steps[0].t - 1 : 0, hp }];
        for (const st of steps) {
            hp = Math.min(1, Math.max(0, hp + st.d));
            out.push({ t: st.t, hp });
        }
        return out;
    }
    const fmt = (ms) => { if (ms < 0) return `-${fmt(-ms + 999)}`; const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
    const $ = (id) => document.getElementById(id);

    function ensureRoot() {
        if (root) return root;
        root = document.createElement('div');
        root.className = 'rp-overlay';
        root.setAttribute('role', 'dialog');
        root.setAttribute('aria-modal', 'true');
        root.setAttribute('aria-label', L('重播播放器'));
        root.hidden = true;
        root.innerHTML = `<div class="rp-frame" id="rp-frame" data-size="full">
                <div class="rp-body" id="rp-body"></div>
                <button type="button" class="rp-close" aria-label="${L('關閉')}" onclick="closeReplayViewer()">✕</button>
            </div>`;
        root.addEventListener('click', (e) => { if (e.target === root) closeReplayViewer(); });
        document.body.appendChild(root);
        document.addEventListener('keydown', onKey);
        return root;
    }

    function onKey(e) {
        if (!root || root.hidden) return;
        if (e.key === 'Escape') { closeReplayViewer(); return; }
        if (!session || !session.audio) return;
        if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && e.target.type !== 'range') return;
        if (e.ctrlKey && (e.key === '+' || e.key === '=' || e.key === '-' || e.key === '_')) {
            e.preventDefault();
            if (session.setScroll && $('rp-speed')) session.setScroll(session.view.scroll + (e.key === '-' || e.key === '_' ? -1 : 1));
            return;
        }
        // a slider the visitor last touched (volume, scroll speed, dim, sizes) takes the arrow keys
        // for fine steps; only the timeline (or nothing) seeks with them
        const slider = e.target && e.target.type === 'range' && e.target.id !== 'rp-seek';
        if (slider && /^Arrow/.test(e.key)) return;
        if (e.key === ' ') { e.preventDefault(); togglePlay(); }
        if (e.key === 'ArrowLeft') { e.preventDefault(); seekBy(-5000); }
        if (e.key === 'ArrowRight') { e.preventDefault(); seekBy(5000); }
    }

    function card(html) {
        $('rp-body').innerHTML = `<div class="rp-card">${html}</div>`;
    }

    function showPicker(msg) {
        card(`<label class="rp-drop" id="rp-drop">
                <input type="file" accept=".osr" hidden onchange="if(this.files[0])loadReplayFile(this.files[0])">
                <span class="rp-drop-icon">▶</span>
                <b>${L('把 .osr 重播檔拖到這裡，或點一下選擇檔案')}</b>
                <small>${L('支援 osu! 全部四個模式。譜面和音樂會自動從 osu.direct 下載。')}</small>
                ${msg ? `<p class="rp-error">${esc(msg)}</p>` : ''}
            </label>
            <form class="rp-url" id="rp-url-form">
                <span class="rp-url-or">${L('或')}</span>
                <input type="text" id="rp-url" inputmode="url" autocomplete="off" placeholder="${L('貼上 osu! 成績網址或成績 ID')}" aria-label="${L('貼上 osu! 成績網址或成績 ID')}">
                <button type="submit" class="rp-btn">${L('載入')}</button>
            </form>`);
        $('rp-url-form').addEventListener('submit', (e) => { e.preventDefault(); loadReplayFromScore($('rp-url').value); });
        const drop = $('rp-drop');
        drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('is-over'); });
        drop.addEventListener('dragleave', () => drop.classList.remove('is-over'));
        drop.addEventListener('drop', (e) => {
            e.preventDefault();
            drop.classList.remove('is-over');
            const f = e.dataTransfer.files && e.dataTransfer.files[0];
            if (f) loadReplayFile(f);
        });
    }

    function showStatus(steps, current, extra) {
        card(`<ol class="rp-steps">${steps.map((s, i) => `<li class="${i < current ? 'is-done' : i === current ? 'is-now' : ''}">${esc(s)}${i === current && extra ? ` <small>${esc(extra)}</small>` : ''}</li>`).join('')}</ol>`);
    }

    function stop() {
        if (!session) return;
        if (window.replayHud) window.replayHud.stop();
        cancelAnimationFrame(session.raf);
        if (session.audio) { session.audio.pause(); session.audio.src = ''; }
        if (session.bgVideo) { session.bgVideo.pause(); session.bgVideo.removeAttribute('src'); session.bgVideo.load(); }
        (session.urls || []).forEach((u) => URL.revokeObjectURL(u));
        if (session.ro) session.ro.disconnect();
        if (session.mixer) session.mixer.close();
        session = null;
    }

    function open() {
        ensureRoot();
        stop();
        root.hidden = false;
        document.documentElement.classList.add('rp-open');
    }

    // the replay page (nav 重播) when the site has it; the window's own picker otherwise
    window.openReplayViewer = function openReplayViewer() {
        if (document.getElementById('page-replay') && typeof switchTab === 'function') { closeReplayViewer(); switchTab('replay'); return; }
        open(); showPicker();
    };
    window.closeReplayViewer = function closeReplayViewer() {
        stop();
        if (root) root.hidden = true;
        document.documentElement.classList.remove('rp-open');
    };

    async function fetchWithProgress(url, onProgress) {
        let res = await fetch(url);
        // a mirror's "not found" can stick in the browser's cache after the map has
        // been mirrored since; ask again past the cache before giving up
        if (!res.ok) res = await fetch(url, { cache: 'reload' });
        if (!res.ok) {
            const err = new Error(res.status === 404 ? L('下載不到這張譜面（osu.direct 上還沒有），稍後再試') : L('下載譜面失敗（HTTP {0}），稍後再試').replace('{0}', res.status));
            err.friendly = true;
            throw err;
        }
        const total = Number(res.headers.get('content-length')) || 0;
        if (!res.body || !res.body.getReader) return new Uint8Array(await res.arrayBuffer());
        const reader = res.body.getReader();
        const parts = [];
        let got = 0;
        for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            parts.push(value);
            got += value.length;
            onProgress(got, total);
        }
        const out = new Uint8Array(got);
        let p = 0;
        for (const part of parts) { out.set(part, p); p += part.length; }
        return out;
    }

    // "https://osu.ppy.sh/scores/123", ".../scores/mania/456" (legacy) or just an id
    function scoreRef(text) {
        const s = String(text || '').trim();
        if (/^(ak|ms):\d{1,12}$/.test(s)) return { id: s }; // a private server's score (the Discord bot's 🎬 Render)
        let m = s.match(/scores\/(osu|taiko|fruits|mania)\/(\d+)/);
        if (m) return { mode: m[1], id: m[2] };
        m = s.match(/scores\/(\d+)/) || s.match(/^(\d{5,12})$/);
        return m ? { id: m[1] } : null;
    }
    async function fetchScoreReplay(ref) {
        const q = new URLSearchParams({ score: ref.id });
        if (ref.mode) q.set('mode', ref.mode);
        const res = await fetch(`/.netlify/functions/replay-fetch?${q}`);
        if (res.status === 404) throw new Error(L('這份成績沒有線上重播（osu! 只保留部分成績的重播）'));
        if (!res.ok) throw new Error(L('取得重播失敗，稍後再試'));
        return new File([await res.arrayBuffer()], `score-${ref.id}.osr`);
    }
    // a score link or id → its replay as a file (js/replay/hub.js's comparison)
    window.replayScoreFile = async function replayScoreFile(text) {
        const ref = scoreRef(text);
        if (!ref) throw new Error(L('看不懂這個網址，請貼 osu! 成績頁的網址（osu.ppy.sh/scores/…）或成績 ID'));
        return fetchScoreReplay(ref);
    };
    window.loadReplayFromScore = async function loadReplayFromScore(text) {
        const ref = scoreRef(text);
        open();
        if (!ref) { showPicker(L('看不懂這個網址，請貼 osu! 成績頁的網址（osu.ppy.sh/scores/…）或成績 ID')); return; }
        card(`<ol class="rp-steps"><li class="is-now">${esc(L('從 osu! 取得重播'))}</li></ol>`);
        window.replayLoadError = '';
        try { await loadReplayFile(await fetchScoreReplay(ref)); }
        catch (err) { window.replayLoadError = err && err.message ? err.message : String(err); showPicker(window.replayLoadError); }
    };

    /* In the desktop app (window.osuDesktop) the map may already be in the visitor's own Songs folder: then its
       files are read from there (no download, and unranked or edited maps work too). The result looks like
       readZip()'s, so the rest of the loading doesn't care where the files came from. */
    async function localMapSource(md5) {
        const D = window.osuDesktop;
        if (!D || !D.files || typeof window.osuLocalDb !== 'function') return null;
        const db = await window.osuLocalDb();
        const e = db && db.byMd5.get(md5);
        if (e && e.lazer && D.lazerSetFiles) return lazerMapSource(D, e);
        if (!e || !e.folder || !e.file) return null;
        const entries = (await D.files(e.folder, true)).map((name) => ({ name }));
        const norm = (n) => String(n || '').toLowerCase().replace(/\\/g, '/');
        const byName = (n) => { const want = norm(n); return entries.find((x) => norm(x.name) === want); };
        const read = async (entry) => {
            const res = await fetch(D.fileUrl(e.folder, entry.name));
            if (!res.ok) throw new Error(L('譜面組裡找不到這個難度'));
            return new Uint8Array(await res.arrayBuffer());
        };
        const osuEntry = byName(e.file);
        if (!osuEntry) return null; // osu!.db still lists it, but it's gone from the disk
        // what the osu! API would say, for maps it doesn't know (no pp or leaderboard for those)
        const bm = { beatmap_id: e.beatmapId > 0 ? e.beatmapId : 0, beatmapset_id: e.setId > 0 ? e.setId : 0, artist: e.artist, title: e.title, creator: e.creator, version: e.version, local: true };
        return { zip: { entries, read, byName }, osuEntry, bm };
    }

    // the same from osu!lazer, which keeps a set's files under their hashes (window.osuDesktop.lazerSetFiles)
    async function lazerMapSource(D, e) {
        const entries = (await D.lazerSetFiles(e.lazer.key)).map(([name, hash]) => ({ name, hash }));
        const norm = (n) => String(n || '').toLowerCase().replace(/\\/g, '/');
        const byName = (n) => { const want = norm(n); return entries.find((x) => norm(x.name) === want); };
        const read = async (entry) => {
            const res = await fetch(D.lazerFileUrl(entry.hash));
            if (!res.ok) throw new Error(L('譜面組裡找不到這個難度'));
            return new Uint8Array(await res.arrayBuffer());
        };
        const osuEntry = entries.find((x) => x.hash === e.lazer.hash); // the .osu file is the one with the beatmap's hash
        if (!osuEntry) return null;
        const bm = { beatmap_id: e.beatmapId > 0 ? e.beatmapId : 0, beatmapset_id: e.setId > 0 ? e.setId : 0, artist: e.artist, title: e.title, creator: e.creator, version: e.version, local: true };
        return { zip: { entries, read, byName }, osuEntry, bm };
    }

    window.loadReplayFile = async function loadReplayFile(file) {
        open();
        const steps = [L('讀取重播檔'), L('查詢譜面'), L('下載譜面和音樂'), L('解壓縮'), L('計算判定')];
        const F = window.replayFormats;
        try {
            showStatus(steps, 0);
            const osrBytes = await file.arrayBuffer();
            const replay = F.parseOsr(osrBytes);
            currentOsr = osrBytes;
            const M = MODES[replay.mode];
            if (!M) throw new Error(L('這個模式的重播目前還不支援（支援 Mania、Catch 和 Taiko）'));

            showStatus(steps, 1);
            const [found, local] = await Promise.all([
                osuFetch(`h=${encodeURIComponent(replay.beatmapMd5)}`).catch(() => null),
                localMapSource(replay.beatmapMd5).catch((err) => { console.warn('[replay] local map', err); return null; }),
            ]);
            const bm = (Array.isArray(found) ? found[0] : null) || (local && local.bm);
            if (!bm) throw new Error(L('找不到這張譜面：可能已經更新過、被刪除，或還沒上架'));

            let zip, map = null;
            if (local) {
                // from the visitor's own osu! folder: the exact difficulty the replay was played on
                steps[2] = L('從你的 osu! 讀取譜面和音樂');
                showStatus(steps, 2);
                zip = local.zip;
                map = F.parseOsuFile(new TextDecoder().decode(await zip.read(local.osuEntry)));
                if (bm.local) {
                    // the API doesn't know this map: BPM and length from the file itself
                    const tp = map.timing.find((x) => x.uninherited && x.beatLength > 0);
                    const last = map.objects[map.objects.length - 1];
                    bm.bpm = tp ? 60000 / tp.beatLength : 0;
                    bm.total_length = last ? (last.endTime || last.time) / 1000 : 0;
                }
            } else {
                showStatus(steps, 2);
                // the difficulty as osu! has it now, when that is the version the replay was played on: the
                // set from osu.direct can still hold an older version of a map updated since (2026-12-17: an SS
                // catch replay judged with the old map showed 136 misses); netlify/functions/osu-file.js
                const official = fetch(`/.netlify/functions/osu-file?b=${encodeURIComponent(bm.beatmap_id)}`)
                    .then((r) => (r.ok ? r.json() : null))
                    .then((j) => (j && j.md5 && j.text && String(j.md5).toLowerCase() === String(replay.beatmapMd5 || '').toLowerCase() ? j.text : null))
                    .catch(() => null);
                const osz = await fetchWithProgress(`https://osu.direct/api/d/${encodeURIComponent(bm.beatmapset_id)}`, (got, total) => {
                    showStatus(steps, 2, total ? `${(got / 1048576).toFixed(1)} / ${(total / 1048576).toFixed(1)} MB` : `${(got / 1048576).toFixed(1)} MB`);
                });
                showStatus(steps, 3);
                zip = await F.readZip(osz.buffer);
                for (const e of zip.entries.filter((x) => /\.osu$/i.test(x.name))) {
                    const m = F.parseOsuFile(new TextDecoder().decode(await zip.read(e)));
                    if (String(m.metadata.BeatmapID) === String(bm.beatmap_id) || m.metadata.Version === bm.version) { map = m; break; }
                }
                const fresh = await official;
                if (fresh) {
                    const m = F.parseOsuFile(fresh);
                    // the objects and timing from the official file; music, background and video from the set,
                    // under the old file's names when the update renamed them (the set's copy is the old one)
                    if (map) {
                        if (!zip.byName(m.audio)) m.audio = map.audio;
                        if (!(m.background && zip.byName(m.background))) m.background = map.background;
                        if (!(m.video && zip.byName(m.video.file))) m.video = map.video;
                    }
                    map = m;
                }
            }
            if (!map) throw new Error(L('譜面組裡找不到這個難度'));
            if (replay.mode === 3 && map.mode !== 3) throw new Error(L('這是轉換譜（由 Standard 轉成 Mania），目前還不支援'));
            const urls = [];
            const audioEntry = zip.byName(map.audio);
            if (!audioEntry) throw new Error(L('譜面組裡找不到音樂檔'));
            const audioUrl = URL.createObjectURL(new Blob([await zip.read(audioEntry)]));
            urls.push(audioUrl);
            // the beatmap's own hit sounds (normal-hitclap2.wav, ...), by name without the extension
            const ownSamples = new Map();
            for (const e of zip.entries) {
                const m = /^([^/\\]+)\.(wav|ogg|mp3)$/i.exec(e.name);
                if (m && !ownSamples.has(m[1].toLowerCase())) ownSamples.set(m[1].toLowerCase(), e);
            }
            map.samples = async (stem) => { const e = ownSamples.get(String(stem).toLowerCase()); return e ? (await zip.read(e)).slice().buffer : null; };
            // the background video, when the set has it in a format a browser plays
            // (mp4 / webm; old .avi and .flv ones keep the still background, except in the automatic
            // recorder, scripts/render-job.mjs, whose window.replayVideoConvert turns them into mp4 with ffmpeg)
            let video = null;
            const vAny = map.video && zip.byName(map.video.file);
            if (vAny && /\.(mp4|m4v|webm|mov)$/i.test(map.video.file)) {
                const type = /\.webm$/i.test(map.video.file) ? 'video/webm' : 'video/mp4';
                const url = URL.createObjectURL(new Blob([await zip.read(vAny)], { type }));
                urls.push(url);
                video = { url, offset: map.video.offset };
            } else if (vAny && typeof window.replayVideoConvert === 'function') {
                try {
                    const blob = await window.replayVideoConvert(await zip.read(vAny), map.video.file);
                    if (blob) { const url = URL.createObjectURL(blob); urls.push(url); video = { url, offset: map.video.offset }; }
                } catch { /* the still background */ }
            }
            let bg = null;
            const bgEntry = map.background && zip.byName(map.background);
            if (bgEntry) { try { bg = await createImageBitmap(new Blob([await zip.read(bgEntry)])); } catch { bg = null; } }

            showStatus(steps, 4);
            await new Promise((r) => setTimeout(r, 0));
            const prep = prepareAligned(M, map, replay);
            if (replay.mode === 2 && window.replaySkin.loadDefaultCatch) prep.defaultSkin = await window.replaySkin.loadDefaultCatch().catch(() => null);
            if (replay.mode === 1 && window.replaySkin.loadDefaultTaiko) prep.defaultSkin = await window.replaySkin.loadDefaultTaiko().catch(() => null);
            if (replay.mode === 0 && window.replaySkin.loadDefaultStd) prep.defaultSkin = await window.replaySkin.loadDefaultStd().catch(() => null);
            if (savedSkins[replay.mode] === undefined) savedSkins[replay.mode] = await window.replaySkin.loadSavedSkin(replay.mode);
            const savedSkin = savedSkins[replay.mode];
            const skinCfg = savedSkin ? await M.skin(savedSkin, prep).catch(() => null) : null;
            startPlayer({ replay, map, bm, prep, audioUrl, bg, video, urls, skinCfg, M });
            // 最近觀看 on the replay page
            if (window.replayHub) window.replayHub.remember(file, replay, bm, M.acc(M.record(replay))).catch(() => {});
        } catch (err) {
            console.error('replay load failed', err);
            open();
            window.replayLoadError = err && err.message ? err.message : String(err); // the 🎬 recorder reports it (render-job.js)
            showPicker(window.replayLoadError);
        }
    };

    /* a replay's mods: the site's decodeOsuMods (the usual ones) plus the bits a stable replay also
       carries, which osu! shows as icons too (ScoreV2 above all: tournaments and our event use it) */
    const MORE_MOD_BITS = [[4, 'TD'], [1 << 20, 'FI'], [1 << 21, 'RD'], [1 << 22, 'CN'], [1 << 23, 'TP'], [1 << 29, 'V2'], [1 << 30, 'MR']];
    function replayModList(bits) {
        const list = typeof decodeOsuMods === 'function' ? decodeOsuMods(bits) : [];
        const b = Number(bits) >>> 0;
        for (const [bit, m] of MORE_MOD_BITS) if ((b & bit) && !list.includes(m)) list.push(m);
        return list;
    }
    function modsLabel(mods) {
        if (typeof decodeOsuMods === 'function') { const m = replayModList(mods); return m.length ? m.join('') : 'NM'; }
        return String(mods);
    }
    function modsHtml(mods) {
        const list = replayModList(mods);
        const shown = list.filter((m) => m !== 'NM' && !(m === 'DT' && list.includes('NC')) && !(m === 'SD' && list.includes('PF')));
        if (!shown.length) return '';
        const badge = (m) => (typeof scModBadge === 'function' ? scModBadge(m) : `<b class="rp-mod-text">${esc(m)}</b>`);
        return `<div class="rp-mods" aria-label="Mods">${shown.map(badge).join('')}</div>`;
    }
    const num1 = (v) => { const n = Number(v) || 0; return Number.isInteger(n) ? String(n) : n.toFixed(1); };

    /* the score after each judged object, in the shape rosu-pp's gradual
       calculation wants: standard counts every object, taiko its hits,
       catch its fruit and droplets, mania its notes */
    function ppStatesFor(mode, prep) {
        const out = [];
        let best = 0;
        if (mode === 0) {
            for (const e of prep.events) {
                best = Math.max(best, e.comboAfter || 0);
                if (!e.count) continue;
                const c = e.countsAfter;
                out.push({ t: e.jt, n: out.length + 1, combo: best, n300: c[300], n100: c[100], n50: c[50], miss: c.MISS, lt: e.ltAfter || 0, se: e.seAfter || 0 });
            }
        } else if (mode === 1) {
            for (const e of prep.events) {
                best = Math.max(best, e.comboAfter || 0);
                const c = e.countsAfter;
                out.push({ t: e.jt, n: out.length + 1, combo: best, n300: c[300], n100: c[100], miss: c.MISS });
            }
        } else if (mode === 2) {
            for (const o of prep.flat) {
                best = Math.max(best, o.comboAfter || 0);
                if (o.kind !== 'fruit' && o.kind !== 'droplet') continue;
                const c = o.countsAfter;
                out.push({ t: o.time, n: out.length + 1, combo: best, n300: c.FRUIT, n100: c.DROP, n50: c.TINY, katu: c.TINYMISS, miss: c.MISS });
            }
        } else if (mode === 3) {
            for (const e of prep.events) {
                best = Math.max(best, e.comboAfter || 0);
                const c = e.countsAfter;
                out.push({ t: e.judgedAt, n: out.length + 1, combo: best, geki: c.MAX, n300: c[300], katu: c[200], n100: c[100], n50: c[50], miss: c.MISS });
            }
        }
        return window.replayThinStates(out);
    }
    // replay-pp.js takes at most 6000 states; a longer map (10,000+ objects) sent them all and
    // got a shorter answer, which the player threw away (pp stayed "–"). Every k-th state and the
    // last one: the server jumps ahead (GradualPerformance.nth), the pp steps between them
    window.replayThinStates = (states, max = 5000) => {
        if (states.length <= max) return states;
        const k = Math.ceil(states.length / max);
        return states.filter((_, i) => i % k === k - 1 || i === states.length - 1);
    };

    function ppLookup(replay, prep, beatmapId, onFinal) {
        const states = ppStatesFor(replay.mode, prep);
        const out = { times: null, values: null };
        if (states.length && beatmapId) {
            fetch(window.REPLAY_PP_ENDPOINT || '/.netlify/functions/replay-pp', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id: Number(beatmapId), mods: replay.mods >>> 0, mode: replay.mode, lazer: replay.mode === 0 && replay.lazerAcc != null, states: states.map(({ t: _t, ...rest }) => rest) }),
            }).then((res) => (res.ok ? res.json() : null)).then((data) => {
                if (!data || !Array.isArray(data.pp) || data.pp.length !== states.length) return;
                out.times = states.map((s2) => s2.t);
                out.raw = data.pp;
                applyOfficial();
            }).catch(() => {});
        }
        /* owner 2026-12-20 (option 1): osu! now runs the 2026-07 pp update, which rosu-pp has not
           released yet; a score that is on osu! ends on osu!'s own pp, the curve before it scaled to
           match. Only when the score osu! returns is this replay's (same map, same player) */
        out.official = null;
        function applyOfficial() {
            if (!out.raw) return;
            const last = out.raw[out.raw.length - 1];
            const k = out.official != null && last > 0 ? out.official / last : 1;
            out.values = k === 1 ? out.raw : out.raw.map((v) => v * k);
            if (onFinal && out.values.length) onFinal(out.values[out.values.length - 1]);
        }
        const sid = Number(replay.scoreId) || 0;
        if (sid > 0 && beatmapId) {
            const m = ['osu', 'taiko', 'fruits', 'mania'][replay.mode | 0];
            fetch(`/.netlify/functions/osu-score?id=${sid}&m=${m}`).then((res) => (res.ok ? res.json() : null)).then((d) => {
                const sc = d && d.score; const pp = sc && Number(sc.pp);
                if (!sc || !Number.isFinite(pp) || pp <= 0) return;
                if (String(d.beatmapId) !== String(beatmapId)) return;
                if (replay.player && sc.username && sc.username.toLowerCase() !== String(replay.player).toLowerCase()) return;
                out.official = pp; applyOfficial();
            }).catch(() => {});
        }
        const look = (t) => {
            if (!out.times) return null;
            let lo = 0, hi = out.times.length - 1, ans = -1;
            while (lo <= hi) { const mid = (lo + hi) >> 1; if (out.times[mid] <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1; }
            return ans < 0 ? 0 : out.values[ans];
        };
        look.official = () => out.official;
        return look;
    }

    /* the running score as the replay goes, shaped like osu!'s (each hit's value,
       catch's combo bonus) and scaled so it ends exactly on the score the replay recorded */
    function scoreTimeline(mode, prep, finalScore) {
        const times = [], vals = [], bonusAt = [];
        let sum = 0, bonus = 0;
        if (mode === 3) {
            const v = { MAX: 320, 300: 300, 200: 200, 100: 100, 50: 50, MISS: 0 };
            for (const e of prep.events || []) { sum += v[e.judge] || 0; times.push(e.judgedAt); vals.push(sum); }
        } else if (mode === 0) {
            /* standard, as stable's score v1 (osu!lazer's LegacyScoreSimulator): an object's result
               plus result × combo before it × the difficulty and mod multiplier / 25; a slider's
               head, repeats and end 30 each and its ticks 10; a spinner 100 a spin and 1000 more a
               spin from the required spins + 3 on */
            const mult = prep.scoreMult || 1;
            const adds = [];
            for (const e of prep.events || []) {
                let v = 0;
                if (e.count) {
                    const base = { 300: 300, 100: 100, 50: 50 }[e.result] || 0;
                    v = base + Math.trunc(Math.max(0, (e.comboAfter || 1) - 1) * (base / 25) * mult);
                } else if (e.part === 'end') v = e.hit ? 30 : 0;
                else if (e.part === 'tick') v = e.hit ? (e.pt === 'tick' ? 10 : 30) : 0;
                else if (e.combo === 1) v = 30; // a slider's head
                adds.push({ t: e.jt, v });
            }
            const gap = (window.replayStd && window.replayStd.SPIN_BONUS_GAP) || 3;
            for (const o of prep.objs || []) {
                if (o.kind !== 'spinner' || !o.turns) continue;
                let n = 1;
                for (const e of o.turns) {
                    while (Math.abs(e.total) >= n * 2 * Math.PI) { adds.push({ t: e.t, v: 100 + (n >= o.required + gap ? 1000 : 0) }); n++; }
                }
            }
            adds.sort((x, y) => x.t - y.t);
            for (const a of adds) { sum += a.v; times.push(a.t); vals.push(sum); }
            prep.scoreModel = sum; // (unscaled, for checking against the replay's own score)
        } else if (mode === 1) {
            // taiko: a hit's value with the combo bonus (up to +100% from 100 combo on, as in stable)
            for (const e of prep.events || []) {
                if (e.result !== 'MISS') sum += (e.result === '300' ? 300 : 150) * (1 + Math.min(100, e.comboAfter || 0) / 100);
                times.push(e.jt); vals.push(sum);
            }
        } else if (mode === 2) {
            for (const o of prep.flat || []) {
                if (!o.caught) continue;
                // a banana: a flat 1100, no combo (stable; lazer's LegacyScoreSimulator), so it is kept out of the scaling
                if (o.kind === 'banana') { bonus += 1100; times.push(o.time); vals.push(sum); bonusAt.push(bonus); continue; }
                const base = o.kind === 'fruit' ? 300 : o.kind === 'droplet' ? 100 : 10;
                sum += base * (1 + Math.max(0, (o.comboAfter || 1) - 1) / 25);
                times.push(o.time); vals.push(sum); bonusAt.push(bonus);
            }
        }
        const k = sum > 0 ? Math.max(0, (Number(finalScore) || 0) - bonus) / sum : 0;
        const valAt = (i) => Math.round(vals[i] * k + (bonusAt.length ? bonusAt[i] : 0));
        const at = (t) => {
            let lo = 0, hi = times.length - 1, ans = -1;
            while (lo <= hi) { const mid = (lo + hi) >> 1; if (times[mid] <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1; }
            return ans < 0 ? 0 : valAt(ans);
        };
        // when the running score first goes above s (Infinity if it never does)
        at.firstAbove = (s) => {
            let lo = 0, hi = times.length - 1, ans = -1;
            while (lo <= hi) { const mid = (lo + hi) >> 1; if (valAt(mid) > s) { ans = mid; hi = mid - 1; } else lo = mid + 1; }
            return ans < 0 ? Infinity : times[ans];
        };
        return at;
    }

    /* early / late hits so far and their mean offset (mania): one pass, looked up by time */
    function timingTimeline(prep) {
        const ev = (prep.events || []).filter((e) => e.hitAt != null && e.judge !== 'MISS');
        const times = [], early = [], late = [], mean = [];
        let ne = 0, nl = 0, sum = 0;
        for (const e of ev) {
            const off = (e.hitAt - e.time) / (prep.rate || 1);
            if (off < 0) ne++; else if (off > 0) nl++;
            sum += off;
            times.push(e.judgedAt); early.push(ne); late.push(nl); mean.push(sum / (ne + nl || 1));
        }
        return (t) => {
            let lo = 0, hi = times.length - 1, ans = -1;
            while (lo <= hi) { const mid = (lo + hi) >> 1; if (times[mid] <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1; }
            return ans < 0 ? { early: 0, late: 0, mean: 0 } : { early: early[ans], late: late[ans], mean: mean[ans] };
        };
    }

    function startPlayer({ replay, map, bm, prep, audioUrl, bg, video, urls, skinCfg, M }) {
        const R = { JUDGE_COLOR: M.colors(), MOD: { NC: 512 } };
        const JUDGES = M.judges;
        const jl = (j) => esc(L(M.labels[j] || j));
        const accOf = M.acc;
        const record = M.record(replay);
        const mapStats = M.stats(map, prep);
        const sr = Number(bm.difficultyrating) || 0;
        const srColor = typeof starRatingColor === 'function' ? starRatingColor(sr) : '#f472b6';
        const played = replay.playedAt && !isNaN(replay.playedAt) ? replay.playedAt.toLocaleDateString() : '';
        // a lazer score's grade as osu! gave it (lazer grades by accuracy, stable by the 300 share)
        const lzRank = replay.lazer && replay.lazer.rank ? ({ X: 'SS', XH: 'SS', SH: 'S' }[replay.lazer.rank] || replay.lazer.rank) : '';
        const rankBase = lzRank || (M.rank ? M.rank(record, accOf(record)) : '');
        const silver = (replay.mods & (8 | 1024)) && (rankBase === 'SS' || rankBase === 'S'); // HD / FL
        const rankKey = silver ? `${rankBase}H` : rankBase;
        const rankImage = (rankBase === 'SS' ? 'X' : rankBase) + (silver ? 'H' : '');
        // a replay's health over time: its own life bar, else one rebuilt from our own
        // judgements (up on good hits, down on misses) so the graph still tells the story
        // (replays from the website carry none)
        function buildLifeBar(r, p) {
            let lb = String(r.lifeBar || '').split(',').map((x) => { const [a, b] = x.split('|'); return { t: Number(a), hp: Number(b) }; }).filter((x) => Number.isFinite(x.t) && Number.isFinite(x.hp));
            if (lb.length < 2 && r.mode === 1) lb = taikoLife(p.events, Number(p.diff && p.diff.hp != null ? p.diff.hp : map.hp) || 5, p.swells || []);
            else if (lb.length < 2) {
                const q = r.mode === 3 ? p.events.map((e) => ({ t: e.judgedAt, q: { MAX: 1, 300: 1, 200: 0.6, 100: 0.3, 50: 0, MISS: -1 }[e.judge] }))
                    : r.mode === 1 ? p.events.map((e) => ({ t: e.jt, q: { 300: 1, 100: 0.5, MISS: -1 }[e.result] }))
                    : r.mode === 2 ? p.flat.filter((o) => o.kind !== 'banana').map((o) => ({ t: o.time, q: o.caught ? (o.kind === 'tiny' ? 0.3 : 1) : o.kind === 'tiny' ? -0.3 : -1 }))
                    : r.mode === 0 ? p.events.filter((e) => e.count).map((e) => ({ t: e.jt, q: { 300: 1, 100: 0.5, 50: 0.2, MISS: -1 }[e.result] }))
                    : [];
                let hp = 1;
                lb = [{ t: q.length ? q[0].t : 0, hp }];
                for (const e of q) {
                    hp = Math.min(1, Math.max(0, hp + (e.q > 0 ? 0.02 * e.q : e.q * 0.08)));
                    lb.push({ t: e.t, hp });
                }
            }
            return lb;
        }
        const lifeBar = buildLifeBar(replay, prep);
        $('rp-body').dataset.mode = String(replay.mode);
        $('rp-body').dataset.hud = prefs.hud;
        $('rp-body').innerHTML = `
            <div class="rp-stage" id="rp-stage"><canvas id="rp-canvas"></canvas><button type="button" class="rp-skip" id="rp-skip" hidden>${L('跳過前奏')} ▸▸</button></div>
            <div class="rp-hud rp-infocard" id="rp-infocard">
                <div class="rp-ic-cover" style="--cover:url('https://assets.ppy.sh/beatmaps/${encodeURIComponent(bm.beatmapset_id)}/covers/card@2x.jpg')">
                    <b class="rp-ic-title">${esc(map.metadata.Title || bm.title)}</b>
                    <span class="rp-ic-artist">${esc(map.metadata.Artist || bm.artist)}</span>
                </div>
                <div class="rp-ic-sec rp-ic-map">
                    <div class="rp-ic-line"><i class="rp-sr" style="background:${srColor}">★ ${sr.toFixed(2)}</i><b class="rp-ic-ellip">${esc(map.metadata.Version || bm.version)}</b></div>
                    <div class="rp-ic-sub rp-ic-ellip">mapped by ${esc(map.metadata.Creator || bm.creator)}</div>
                    <dl class="rp-ic-stats" style="grid-template-columns: repeat(${mapStats.length + 2}, minmax(0, 1fr))">
                        ${mapStats.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}
                        <div><dt>BPM</dt><dd>${Math.round((Number(bm.bpm) || 0) * prep.rate)}</dd></div>
                        <div><dt>${L('長度')}</dt><dd>${fmt(((Number(bm.total_length) || 0) * 1000) / prep.rate)}</dd></div>
                    </dl>
                </div>
                <div class="rp-ic-sec rp-ic-player">
                    <img class="rp-avatar" id="rp-avatar" alt="" hidden>
                    <div class="rp-ic-who">
                        <div class="rp-ic-line"><b class="rp-ic-ellip">${esc(replay.player)}</b><img class="rp-flag" id="rp-flag" alt="" hidden></div>
                        <div class="rp-ic-sub" id="rp-who-stats">&nbsp;</div>
                    </div>
                </div>
                <div class="rp-ic-sec rp-ic-play">
                    <div class="rp-ic-line rp-ic-sub"><span class="rp-ic-mods">${esc(modsLabel(replay.mods))}</span>${played ? `<span>${esc(played)}</span>` : ''}</div>
                    <dl class="rp-ic-stats rp-ic-result">
                        <div><dt>${L('準確率')}</dt><dd>${(accOf(record) * 100).toFixed(2)}%</dd></div>
                        <div><dt>${L('連擊')}</dt><dd>${replay.maxCombo.toLocaleString()}x</dd></div>
                    </dl>
                    <div class="rp-ic-counts" style="grid-template-columns: repeat(${JUDGES.length}, minmax(0, 1fr))">${JUDGES.map((j) => `<span><i style="color:${R.JUDGE_COLOR[j]}">${jl(j)}</i>${record[j]}</span>`).join('')}</div>
                </div>
            </div>
            <div class="rp-hud rp-hud-top" id="rp-hud-top">
                <div class="rp-gauge">
                    <svg class="rp-pie" viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="15.5"></circle><path id="rp-pie" d=""></path></svg>
                    <span class="rp-acc" id="rp-acc">100.00%</span>
                </div>
                ${modsHtml(replay.mods)}
                <div class="rp-pp" title="${L('目前的 PP')}"><b id="rp-pp">–</b><small>pp</small></div>
            </div>
            <div class="rp-hud rp-hud-tr" id="rp-hud-stats">
                <dl class="rp-live-counts">${JUDGES.map((j) => `<dt style="color:${R.JUDGE_COLOR[j]}">${jl(j)}</dt><dd id="rp-c-${j}">0</dd>`).join('')}
                    ${M.ur ? '<dt class="rp-ur">UR</dt><dd id="rp-ur">0</dd>' : ''}</dl>
                ${M.hands ? `<div class="rp-hands">
                    <div><small>L MISS</small><b id="rp-lmiss">0</b></div>
                    <div><small>R MISS</small><b id="rp-rmiss">0</b></div>
                </div>` : ''}
            </div>
            <div class="rp-rotate" id="rp-rotate" role="dialog" aria-label="${L('請把手機轉成橫向')}">
                <span class="rp-rotate-ic" aria-hidden="true">📱</span>
                <b>${L('請把手機轉成橫向')}</b>
                <span>${L('重播只能橫向觀看，轉過來就會繼續播放')}</span>
                <button type="button" class="rp-btn" id="rp-rotate-fs">${L('全螢幕橫向播放')}</button>
            </div>
            <div class="rp-start" id="rp-start">
                <div class="rp-start-card" role="dialog" aria-label="${L('開始播放')}">
                    <div class="rp-start-head" style="--cover:url('https://assets.ppy.sh/beatmaps/${encodeURIComponent(bm.beatmapset_id)}/covers/cover@2x.jpg')">
                        <b class="rp-start-title rp-ic-ellip">${esc(map.metadata.Title || bm.title)}</b>
                        <span class="rp-ic-ellip">${esc(map.metadata.Artist || bm.artist)} · [${esc(map.metadata.Version || bm.version)}]</span>
                        <span class="rp-start-meta rp-ic-ellip"><i class="rp-sr" style="background:${srColor}">★ ${sr.toFixed(2)}</i> mapped by ${esc(map.metadata.Creator || bm.creator)}</span>
                    </div>
                    <div class="rp-start-main">
                        <div class="rp-start-info">
                            <div class="rp-start-who">
                                <img class="rp-avatar" id="rp-start-avatar" alt="" hidden>
                                <div class="rp-ic-who">
                                    <div class="rp-ic-line"><b class="rp-ic-ellip">${esc(replay.player)}</b><img class="rp-flag" id="rp-start-flag" alt="" hidden></div>
                                    <div class="rp-ic-sub" id="rp-start-stats">&nbsp;</div>
                                </div>
                            </div>
                            <div class="rp-start-res">
                                ${rankBase ? `<b class="rp-start-rank rp-res-rank" data-rank="${rankKey}">${rankBase}</b>` : ''}
                                <span><small>${L('準確率')}</small><b>${(accOf(record) * 100).toFixed(2)}%</b></span>
                                <span><small>PP</small><b class="rp-start-pp" id="rp-start-pp">–</b></span>
                                <span><small>${L('連擊')}</small><b>${replay.maxCombo.toLocaleString()}x</b></span>
                            </div>
                            <div class="rp-ic-sub rp-start-mods">${esc(modsLabel(replay.mods))}${played ? ` · ${esc(played)}` : ''}</div>
                        </div>
                        <button type="button" class="rp-start-play" id="rp-start-play" aria-label="${L('播放')}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12-7.5z"/></svg></button>
                    </div>
                    <div class="rp-seg rp-viewpick rp-start-views" role="radiogroup" aria-label="${L('畫面')}">${[['game', L('遊戲畫面'), L('和遊戲裡看重播一樣')], ['custom', L('自訂'), L('歌曲、玩家、判定數和 PP')]].map(([v, lab, sub]) => `<button type="button" role="radio" data-v="${v}" aria-checked="${prefs.hud === v}"><b>${lab}</b><small>${sub}</small></button>`).join('')}</div>
                    <div class="rp-start-looks" id="rp-start-looks" role="group" aria-label="${L('風格')}" ${prefs.hud === 'custom' ? '' : 'hidden'}><span class="rp-start-looks-lab">${L('風格')}</span>${HUD_LOOKS.map(([k, , c1, c2]) => `<button type="button" data-look="${k}" style="--l1:${c1};--l2:${c2}" aria-pressed="${hudLookNow(replay.mode) === k}"><i></i>${L(k)}</button>`).join('')}</div>
                    <small class="rp-start-hint">${L('空白鍵：播放／暫停　←／→：前後 5 秒')} · ${L('之後也能在下面的控制列切換')}</small>
                </div>
            </div>
            <div class="rp-pause" id="rp-pause" hidden>
                <button type="button" class="rp-pause-btn" data-act="resume"><span class="rp-pause-ic">▶</span>${L('繼續觀看')}</button>
                <button type="button" class="rp-pause-btn" data-act="restart"><span class="rp-pause-ic">↺</span>${L('從頭再看')}</button>
                <button type="button" class="rp-pause-btn" data-act="change"><span class="rp-pause-ic">☰</span>${L('換一個重播')}</button>
            </div>
            <div class="rp-results" id="rp-results" hidden>
                <div class="rp-res-card" role="dialog" aria-label="${L('結算')}">
                    <div class="rp-res-head" style="--cover:url('https://assets.ppy.sh/beatmaps/${encodeURIComponent(bm.beatmapset_id)}/covers/cover@2x.jpg')">
                        <b class="rp-ic-ellip">${esc(map.metadata.Artist || bm.artist)} - ${esc(map.metadata.Title || bm.title)} [${esc(map.metadata.Version || bm.version)}]</b>
                        <span class="rp-ic-ellip">mapped by ${esc(map.metadata.Creator || bm.creator)} · ${esc(replay.player)}${played ? ` · ${esc(played)}` : ''}</span>
                    </div>
                    <div class="rp-res-main">
                        <div class="rp-res-left">
                            <div class="rp-res-score"><small>${L('分數')}</small><b>${(Number(replay.score) || 0).toLocaleString()}</b></div>
                            <div class="rp-res-counts" style="grid-template-columns: repeat(${Math.min(3, JUDGES.length)}, minmax(0, 1fr))">${JUDGES.map((j) => `<div><small style="color:${R.JUDGE_COLOR[j]}">${jl(j)}</small><b>${record[j]}</b></div>`).join('')}</div>
                            <div class="rp-res-pair">
                                <div><small>${L('最大連擊')}</small><b>${replay.maxCombo.toLocaleString()}x</b></div>
                                <div><small>${L('準確率')}</small><b>${(accOf(record) * 100).toFixed(2)}%</b></div>
                            </div>
                        </div>
                        <div class="rp-res-right">
                            <div class="rp-res-rank" data-rank="${rankKey}">${rankBase}</div>
                            <div class="rp-res-mods">${esc(modsLabel(replay.mods))}</div>
                        </div>
                    </div>
                    <div class="rp-res-actions" id="rp-res-actions">
                        <button type="button" class="rp-btn" id="rp-res-again">↺ ${L('再看一次')}</button>
                        <button type="button" class="rp-btn" id="rp-res-hide">${L('關閉結算')}</button>
                        <button type="button" class="rp-btn" onclick="openReplayViewer()">⏏ ${L('換一個重播')}</button>
                    </div>
                </div>
            </div>
            <div class="rp-bottom">
                <div class="rp-seekbar" id="rp-seekbar">
                    <span class="rp-seek-t" id="rp-seek-now">0:00</span>
                    <span class="rp-seek-track"><input type="range" class="rp-seek" id="rp-seek" min="0" max="1000" step="1" value="0" aria-label="${L('進度')}"><output class="rp-seek-tip" id="rp-seek-tip" hidden>0:00</output></span>
                    <span class="rp-seek-t" id="rp-seek-end">0:00</span>
                </div>
                <div class="rp-bar">
                    <button type="button" class="rp-play" id="rp-play" aria-label="${L('播放')}">▶</button>
                    <span class="rp-time"><span id="rp-time">0:00</span> / <span id="rp-dur">0:00</span></span>
                    <span class="rp-ctl rp-vol">
                        <button type="button" class="rp-icon" id="rp-mute" aria-label="${L('靜音')}">🔊</button>
                        <input type="range" id="rp-volume" min="0" max="1" step="0.01" value="${prefs.volume}" aria-label="${L('總音量')}" title="${L('總音量')}">
                    </span>
                    <label class="rp-ctl" title="${L('播放速度')}"><span class="rp-ctl-name">${L('速度')}</span>
                        <select id="rp-rate">${RATES.map((r) => `<option value="${r}"${r === 1 ? ' selected' : ''}>${r}×</option>`).join('')}</select>
                    </label>
                    ${M.scroll ? `<label class="rp-ctl rp-scroll" title="${L('捲動速度（Ctrl + ＋／－）')}"><span class="rp-ctl-name">${L('捲動')}</span><span class="rp-scroll-wrap"><output id="rp-scroll-val">${Number(prefs.scroll).toFixed(1)}</output><input type="range" id="rp-speed" min="1" max="40" step="0.1" value="${prefs.scroll}" aria-label="${L('捲動速度')}"></span></label>` : ''}
                    <button type="button" class="rp-icon" id="rp-fs" aria-label="${L('全螢幕')}" title="${L('全螢幕')}">⛶</button>
                    <span class="rp-seg rp-viewpick rp-viewbar" id="rp-viewbar" role="radiogroup" aria-label="${L('畫面')}">${[['game', L('遊戲')], ['custom', L('自訂')]].map(([v, lab]) => `<button type="button" role="radio" data-v="${v}" aria-checked="${prefs.hud === v}">${lab}</button>`).join('')}</span>
                    <span class="rp-spacer"></span>
                    <details class="rp-menu">
                        <summary class="rp-btn" title="${L('皮膚・設定')}">⚙<span class="rp-btn-text"> ${L('皮膚・設定')}</span></summary>
                        <div class="rp-menu-panel">
                            <div class="rp-menu-head"><b>${L('皮膚・設定')}</b><button type="button" class="rp-menu-ibtn" id="rp-help-btn" title="${L('操作說明')}" aria-label="${L('操作說明')}">?</button><button type="button" class="rp-menu-ibtn" aria-label="${L('關閉')}" onclick="this.closest('details').open = false">✕</button></div>
                            <div class="rp-tabs" role="tablist">${[['view', L('畫面')], ['skin', L('皮膚')], ['sound', L('聲音')], ['discord', 'Discord'], ['check', L('成績核對')]].map(([k, lab]) => `<button type="button" role="tab" data-tab="${k}" aria-selected="false">${lab}</button>`).join('')}</div>
                            <div class="rp-tabpages">
                            <div class="rp-tabpage" data-tab="view" role="tabpanel">
                                <div class="rp-opt rp-opt-hud">
                                    <span class="rp-seg" id="rp-hud-mode" role="radiogroup">${[['game', L('遊戲畫面')], ['custom', L('自訂')]].map(([v, lab]) => `<button type="button" role="radio" data-v="${v}" aria-checked="${prefs.hud === v}">${lab}</button>`).join('')}</span>
                                    <small class="rp-opt-hint">${L('遊戲畫面和遊戲裡看重播一樣；自訂顯示歌曲、玩家、判定數和 PP，版面可以自己排')}</small></div>
                                <label class="rp-opt">${L('背景暗度')} <output id="rp-dim-val"></output><input type="range" id="rp-dim" min="0" max="1" step="0.01" value="${prefs.dim}" aria-label="${L('背景暗度')}"></label>
                                <label class="rp-opt">${L('背景模糊')} <output id="rp-blur-val"></output><input type="range" id="rp-blur" min="0" max="1" step="0.05" value="${Number(prefs.bgBlur) || 0}" aria-label="${L('背景模糊')}"></label>
                                <div class="rp-checks">
                                ${replay.mode === 0 || replay.mode === 2 ? `<label class="rp-opt rp-opt-check"><input type="checkbox" id="rp-border"${prefs.border !== false ? ' checked' : ''}> ${L('遊戲區邊框')}</label>` : ''}
                                ${replay.mode === 0 || replay.mode === 2 ? `<label class="rp-opt rp-opt-check" title="${L('背景跟著游標（catch 是接水果的人）微微移動')}"><input type="checkbox" id="rp-parallax"${prefs.parallax ? ' checked' : ''}> ${L('背景視差')}</label>` : ''}
                                ${video ? `<label class="rp-opt rp-opt-check"><input type="checkbox" id="rp-bgvideo"${prefs.bgVideo !== false ? ' checked' : ''}> ${L('背景影片')}</label>` : ''}
                                <label class="rp-opt rp-opt-check"><input type="checkbox" id="rp-board"${prefs.board !== false ? ' checked' : ''}> ${L('左側排行榜')}</label>
                                ${replay.mode !== 1 ? `<label class="rp-opt rp-opt-check" title="${L('連擊到 30、60、100… 時從旁邊跳出皮膚的圖（osu! 預設關閉）')}"><input type="checkbox" id="rp-burst"${prefs.comboBurst ? ' checked' : ''}> ${L('連擊爆發圖')}</label>` : ''}
                                </div>
                                ${replay.mode === 0 ? `<label class="rp-opt">${L('游標大小')} <output id="rp-cursor-val">${Math.round(prefs.cursorScale * 100)}%</output><input type="range" id="rp-cursor" min="0.5" max="2" step="0.05" value="${prefs.cursorScale}"></label>` : ''}
                                ${M.ur ? `<label class="rp-opt">${L('誤差條大小')} <output id="rp-error-val">${Math.round(prefs.meterScale * 100)}%</output><input type="range" id="rp-error" min="0.5" max="2.5" step="0.05" value="${prefs.meterScale}"></label>` : ''}
                            </div>
                            <div class="rp-tabpage" data-tab="skin" role="tabpanel">
                                <div class="rp-opt"><span class="rp-skin-name" id="rp-skin-name">${esc(savedSkins[replay.mode] ? savedSkins[replay.mode].name : L('預設'))}</span>
                                    <span class="rp-skin-btns">
                                        <label class="rp-btn">${L('上傳皮膚（.osk / .zip）')}<input type="file" accept=".osk,.zip" hidden id="rp-skin-file"></label>
                                        <button type="button" class="rp-btn" id="rp-skin-reset">${L('恢復預設')}</button>
                                    </span>
                                    <select class="rp-skin-pick" id="rp-skin-pick" aria-label="${L('從「我的皮膚」選')}" hidden><option value="">${L('從「我的皮膚」選')}</option></select>
                                    <select class="rp-skin-pick" id="rp-skin-osu" aria-label="${L('從 osu! 的 Skins 資料夾選')}" hidden><option value="">${L('從 osu! 的 Skins 資料夾選')}</option></select>
                                    <small class="rp-skin-note">${L('上傳的皮膚也會收進「我的皮膚」')}</small></div>
                                ${replay.mode === 0 || replay.mode === 2 ? `<label class="rp-opt rp-opt-check" title="${L('音符用皮膚的顏色，不用譜面自己的（osu! 的「忽略所有譜面皮膚」）')}"><input type="checkbox" id="rp-ignoremap"${prefs.ignoreMapSkin ? ' checked' : ''}> ${L('忽略譜面皮膚')}</label>` : ''}
                            </div>
                            <div class="rp-tabpage" data-tab="sound" role="tabpanel">
                                <label class="rp-opt">${L('音樂音量')} <output id="rp-music-val">${Math.round(prefs.music * 100)}%</output><input type="range" id="rp-music" min="0" max="1" step="0.01" value="${prefs.music}"></label>
                                <label class="rp-opt">${L('音效音量')} <output id="rp-fx-val">${Math.round(prefs.fx * 100)}%</output><input type="range" id="rp-fx" min="0" max="1" step="0.01" value="${prefs.fx}"></label>
                                <div class="rp-opt rp-opt-offset"><div class="rp-offset-head"><label for="rp-offset">${L('音樂偏移（offset）')}</label><output id="rp-offset-val"></output><button type="button" class="rp-offset-reset" id="rp-offset-reset">${L('歸零')}</button></div>
                                    <input type="range" id="rp-offset" min="-300" max="300" step="1" value="${Number(prefs.audioOffset) || 0}">
                                    <small class="rp-opt-hint">${L('音樂比畫面早就往右拉，比畫面晚就往左拉；方向鍵一次 1 ms')}</small></div>
                                <div class="rp-opt rp-opt-cmp">${L('比較時的打擊音效')}
                                    <span class="rp-seg" id="rp-cmp-sound" role="radiogroup">${[['a', L('左邊玩家')], ['b', L('右邊玩家')], ['both', L('兩邊')]].map(([v, lab]) => `<button type="button" role="radio" data-v="${v}" aria-checked="${(prefs.cmpSound || 'a') === v}">${lab}</button>`).join('')}</span>
                                    <small class="rp-opt-hint">${L('兩邊：左耳是左邊玩家，右耳是右邊玩家')}</small></div>
                            </div>
                            <div class="rp-tabpage" data-tab="discord" role="tabpanel">
                                <div class="rp-opt rp-opt-sync" id="rp-render-sync"></div>
                            </div>
                            <div class="rp-tabpage" data-tab="check" role="tabpanel">
                                <table class="rp-counts"><thead><tr><th></th><th>${L('本站判定')}</th><th>${L('重播紀錄')}</th></tr></thead>
                                    <tbody>${JUDGES.map((j) => `<tr><th style="color:${R.JUDGE_COLOR[j]}">${jl(j)}</th><td>${prep.counts[j]}</td><td>${record[j]}</td></tr>`).join('')}</tbody>
                                    <tfoot><tr><th>${L('準確率')}</th><td>${(accOf({ ...prep.counts, v2: record.v2 }) * 100).toFixed(2)}%</td><td>${(accOf(record) * 100).toFixed(2)}%</td></tr></tfoot></table>
                                <p class="rp-note">${L('「本站判定」是播放器依按鍵時間自己算的，和遊戲可能有些微差距；畫面上的即時數字也是用它算的。')}</p>
                            </div>
                            </div>
                            <div class="rp-help" id="rp-help" hidden><b>${L('操作說明')}</b><dl>
                                <dt><kbd>Space</kbd></dt><dd>${L('播放／暫停')}</dd>
                                <dt><kbd>←</kbd> <kbd>→</kbd></dt><dd>${L('倒退／快轉 5 秒')}</dd>
                                ${replay.mode === 3 ? `<dt><kbd>Ctrl</kbd> <kbd>+</kbd> <kbd>−</kbd></dt><dd>${L('調整下落速度')}</dd>` : ''}
                                <dt><kbd>Esc</kbd></dt><dd>${L('關閉重播')}</dd>
                                <dt><kbd>⟷</kbd></dt><dd>${L('拖曳下方時間軸可以跳到任何地方；滑鼠不動時控制列會自動藏起來')}</dd></dl>
                                <button type="button" class="rp-btn" id="rp-help-back">${L('返回設定')}</button></div>
                        </div>
                    </details>
                    <button type="button" class="rp-btn" id="rp-share-btn" title="${L('分享連結')}">🔗<span class="rp-btn-text"> ${L('分享')}</span></button>
                    ${MODES[replay.mode] ? `<button type="button" class="rp-btn" id="rp-compare-btn" title="${L('雙人比較')}">⚔<span class="rp-btn-text"> ${L('雙人比較')}</span></button>` : ''}
                    <button type="button" class="rp-btn" onclick="openReplayViewer()" title="${L('換一個重播')}" aria-label="${L('換一個重播')}">⏏<span class="rp-btn-text"> ${L('換一個重播')}</span></button>
                </div>
            </div>`;

        // the player's profile in this mode: avatar, country, total PP, ranks
        // the video's opening shows the player's flag: Twemoji (CC BY 4.0), which
        // sends CORS headers, so the canvas stays recordable
        const introFlag = new Image();
        introFlag.crossOrigin = 'anonymous';
        const profileP = osuFetch(`u=${encodeURIComponent(replay.player)}&type=string&m=${replay.mode}`).then((r) => {
            const u = Array.isArray(r) ? r[0] : null;
            if (u && /^[A-Za-z]{2}$/.test(u.country || '')) {
                const cps = [...String(u.country).toUpperCase()].map((ch) => (0x1f1e6 + ch.charCodeAt(0) - 65).toString(16)).join('-');
                introFlag.src = `https://cdn.jsdelivr.net/gh/jdecked/twemoji@15.1.0/assets/72x72/${cps}.png`;
            }
            if (!u || !$('rp-who-stats')) return;
            const av = $('rp-avatar');
            av.src = `https://a.ppy.sh/${encodeURIComponent(u.user_id)}`;
            av.hidden = false;
            av.onerror = () => { av.hidden = true; };
            if (u.country) {
                const fl = $('rp-flag');
                fl.src = `https://flagcdn.com/48x36/${String(u.country).toLowerCase()}.png`;
                fl.alt = u.country;
                fl.title = u.country;
                fl.hidden = false;
            }
            const n = (v) => Number(v || 0).toLocaleString();
            $('rp-who-stats').innerHTML = `<b>${n(Math.round(Number(u.pp_raw) || 0))}pp</b> · 🌐 #${n(u.pp_rank)} · ${esc(u.country || '')} #${n(u.pp_country_rank)}`;
            const sa = $('rp-start-avatar'), sf = $('rp-start-flag'), ss = $('rp-start-stats');
            if (sa) { sa.onerror = () => { sa.hidden = true; }; sa.src = av.src; sa.hidden = false; }
            if (sf && u.country) { sf.src = `https://flagcdn.com/48x36/${String(u.country).toLowerCase()}.png`; sf.alt = u.country; sf.title = u.country; sf.hidden = false; }
            if (ss) ss.innerHTML = $('rp-who-stats').innerHTML;
        }).catch(() => {});

        const audio = new Audio(audioUrl);
        audio.preload = 'auto';
        // the sliders' positions as the ear hears them: squared, so the middle sounds like the middle of a
        // headphone knob (owner 2026-12-15; osuVolumeCurve in js/osu.js)
        const earVol = (v) => { v = Math.max(0, Math.min(1, v)); return v * v; };
        const musicVol = () => earVol(prefs.volume * prefs.music);
        const fxVol = () => (prefs.muted ? 0 : earVol(prefs.volume * prefs.fx));
        audio.volume = musicVol();
        audio.muted = !!prefs.muted;
        let userRate = 1;
        const applyRate = () => { audio.playbackRate = prep.rate * userRate; };
        applyRate();
        audio.preservesPitch = !(replay.mods & R.MOD.NC);
        const canvas = $('rp-canvas');
        const stage = $('rp-stage');
        let ctx = canvas.getContext('2d');
        let view = { w: 0, h: 0, dpr: 1, scroll: Number(prefs.scroll) || 24, bg, bgDim: prefs.dim, skin: skinCfg, cursorScale: Number(prefs.cursorScale) || 1, errorScale: Number(prefs.meterScale) || 1, hud: prefs.hud, hudInset: 40, ignoreMapSkin: !!prefs.ignoreMapSkin, bgBlur: Number(prefs.bgBlur) || 0, parallax: !!prefs.parallax };
        session = { audio, urls, prep, map, replay, view, raf: 0 };
        // scroll speed as in osu! (1-40, default 24); the value rides above the slider thumb
        function setScroll(v) {
            view.scroll = Math.min(40, Math.max(1, Math.round(v * 10) / 10));
            prefs.scroll = view.scroll;
            savePrefs();
            const input = $('rp-speed'), out = $('rp-scroll-val');
            if (input && Number(input.value) !== view.scroll) input.value = String(view.scroll);
            if (out) {
                out.textContent = view.scroll.toFixed(1);
                out.style.left = `${((view.scroll - 1) / 39) * 100}%`;
            }
        }
        session.setScroll = setScroll;

        const muteBtn = $('rp-mute');
        const showMute = () => { muteBtn.textContent = audio.muted || prefs.volume === 0 ? '🔇' : '🔊'; };
        showMute();
        muteBtn.addEventListener('click', () => { audio.muted = !audio.muted; prefs.muted = audio.muted; savePrefs(); showMute(); if (session && session.mixer) session.mixer.setVolume(fxVol()); });
        $('rp-volume').addEventListener('input', (e) => {
            prefs.volume = Number(e.target.value);
            if (prefs.volume > 0 && audio.muted) audio.muted = false;
            audio.volume = musicVol();
            prefs.muted = audio.muted; savePrefs(); showMute();
            if (session && session.mixer) session.mixer.setVolume(fxVol());
        });
        const volSlider = (id, key, out) => {
            const el = $(id);
            if (!el) return;
            el.addEventListener('input', (e) => {
                prefs[key] = Number(e.target.value);
                $(out).textContent = `${Math.round(prefs[key] * 100)}%`;
                savePrefs();
                audio.volume = musicVol();
                if (session && session.mixer) session.mixer.setVolume(fxVol());
                if (key === 'cursorScale') view.cursorScale = prefs.cursorScale;
                if (key === 'meterScale') view.errorScale = prefs.meterScale;
            });
        };
        volSlider('rp-music', 'music', 'rp-music-val');
        volSlider('rp-fx', 'fx', 'rp-fx-val');
        $('rp-hud-mode').addEventListener('click', (e) => {
            const b = e.target.closest('[data-v]');
            if (!b) return;
            prefs.hud = view.hud = b.dataset.v; savePrefs();
            $('rp-body').dataset.hud = prefs.hud;
            if (session && session.cmp) view.hud = prefs.hud === 'custom' ? 'game' : prefs.hud; // a comparison has no custom layout yet
            else if (prefs.hud === 'custom') startOwnHud(); else if (window.replayHud) window.replayHud.stop();
            for (const x of $('rp-hud-mode').children) x.setAttribute('aria-checked', String(x === b));
            // the start card's and the control bar's view switches
            for (const x of document.querySelectorAll('.rp-viewpick [data-v]')) x.setAttribute('aria-checked', String(x.dataset.v === prefs.hud));
            if ($('rp-start-looks')) $('rp-start-looks').hidden = prefs.hud !== 'custom';
        });
        $('rp-viewbar').addEventListener('click', (e) => {
            const v = e.target.closest('[data-v]');
            const b = v && $('rp-hud-mode').querySelector(`[data-v="${v.dataset.v}"]`);
            if (b) b.click();
        });
        $('rp-cmp-sound').addEventListener('click', (e) => {
            const b = e.target.closest('[data-v]');
            if (!b) return;
            prefs.cmpSound = b.dataset.v; savePrefs();
            for (const x of $('rp-cmp-sound').children) x.setAttribute('aria-checked', String(x === b));
        });
        volSlider('rp-cursor', 'cursorScale', 'rp-cursor-val');
        { // the settings panel's tabs (owner picked layout A, 2026-12-20); the last tab is remembered
            const tabs = [...document.querySelectorAll('.rp-tabs [data-tab]')], pages = [...document.querySelectorAll('.rp-tabpage')];
            const show = (k) => { if (!tabs.some((b) => b.dataset.tab === k)) k = 'view'; tabs.forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === k))); pages.forEach((pg) => { pg.hidden = pg.dataset.tab !== k; }); };
            tabs.forEach((b) => b.addEventListener('click', () => { show(b.dataset.tab); prefs.setTab = b.dataset.tab; savePrefs(); }));
            show(prefs.setTab || 'view');
            const help = $('rp-help');
            $('rp-help-btn').addEventListener('click', () => { help.hidden = !help.hidden; });
            $('rp-help-back').addEventListener('click', () => { help.hidden = true; });
            const pct = (id) => { const el = $(id), o = $(`${id}-val`); if (!el || !o) return; const up = () => { o.textContent = `${Math.round(Number(el.value) * 100)}%`; }; up(); el.addEventListener('input', up); };
            pct('rp-dim'); pct('rp-blur');
        }
        {
            const off = $('rp-offset'), out = $('rp-offset-val');
            const show = () => { const v = Number(prefs.audioOffset) || 0; out.textContent = `${v > 0 ? '+' : ''}${v} ms`; off.value = v; };
            const setOff = (v) => { const t = clock.now(); prefs.audioOffset = Math.round(v); savePrefs(); show(); clock.seekTo(t); };
            if (off) { show(); off.addEventListener('input', (e) => setOff(Number(e.target.value))); $('rp-offset-reset').addEventListener('click', () => setOff(0)); }
        }
        volSlider('rp-error', 'meterScale', 'rp-error-val'); // (meterScale: 100% is stable's own size; the old errorScale was relative to a smaller bar)
        $('rp-rate').addEventListener('change', (e) => { userRate = Number(e.target.value) || 1; applyRate(); });
        $('rp-fs').addEventListener('click', () => {
            const frame = $('rp-frame');
            if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
            else if (frame.requestFullscreen) frame.requestFullscreen().then(lockLandscape).catch(() => {});
        });
        /* Phones watch in landscape only: held upright, the replay pauses under a
           note asking to turn the phone (CSS shows .rp-rotate); where the browser
           allows it (Android, in full screen) the button turns it for them. */
        const lockLandscape = () => {
            if (!(window.matchMedia && matchMedia('(pointer: coarse)').matches)) return;
            try { const o = screen.orientation; if (o && o.lock) o.lock('landscape').catch(() => {}); } catch { /* not allowed here */ }
        };
        $('rp-rotate-fs').addEventListener('click', () => {
            const frame = $('rp-frame');
            if (!document.fullscreenElement && frame.requestFullscreen) frame.requestFullscreen().then(lockLandscape).catch(() => {});
            else lockLandscape();
        });
        const uprightPhone = window.matchMedia ? matchMedia('(orientation: portrait) and (max-width: 760px)') : null;
        let pausedUpright = false;
        // (the pausing is in the frame loop, so a replay opened upright waits too;
        // onchange rather than a listener, so the next replay's player replaces it)
        if (uprightPhone) uprightPhone.onchange = () => {
            if (uprightPhone.matches || !pausedUpright) return;
            pausedUpright = false;
            if (!clock.running()) clock.toggle();
        };

        const resize = () => {
            // the layout size, not the size on screen: the layout editor shrinks the stage with a transform
            const r = stage.getBoundingClientRect();
            view.dpr = Math.min(2, window.devicePixelRatio || 1);
            view.w = Math.max(200, stage.clientWidth || r.width);
            view.h = Math.max(200, stage.clientHeight || r.height);
            canvas.width = Math.round(view.w * view.dpr);
            canvas.height = Math.round(view.h * view.dpr);
            canvas.style.width = `${view.w}px`;
            canvas.style.height = `${view.h}px`;
        };
        session.ro = new ResizeObserver(resize);
        session.ro.observe(stage);
        resize();

        const seek = $('rp-seek'), playBtn = $('rp-play');
        const seekNow = $('rp-seek-now');
        const timeEl = $('rp-time'), durEl = $('rp-dur'), accEl = $('rp-acc'), urEl = $('rp-ur');
        const lEl = $('rp-lmiss'), rEl = $('rp-rmiss');
        const countEls = Object.fromEntries(JUDGES.map((j) => [j, $(`rp-c-${j}`)]));
        // the timeline runs to the moment the results have faded in (the way out
        // takes about 3 s after the last object), even past the end of the music
        const endMs = () => Math.max(prep.lastTime + 3400 * (prep.rate || 1), (audio.duration || 0) * 1000);
        /* Where the replay starts. osu! never starts with a note on screen: when the first
           note comes early it gives silent time before the music (as lazer does: 2 s before
           the first note, or the map's AudioLeadIn when that is longer), so the clock can
           run below 0 before the song starts. */
        const first = prep.notes.length ? prep.notes[0].time : 0;
        const leadIn = Number((map && map.general && map.general.AudioLeadIn) || 0);
        const START = Math.min(0, first - 2000 * (prep.rate || 1), leadIn > 0 ? first - leadIn : 0);
        const span = () => endMs() - START;
        const setPlayIcon = (on) => { playBtn.textContent = on ? '❚❚' : '▶'; playBtn.setAttribute('aria-label', L(on ? '暫停' : '播放')); $('rp-body').classList.toggle('rp-playing', !!on); if (on && $('rp-start')) $('rp-start').hidden = true; };
        /* The player's clock: the music's own time, and once the music has ended,
           a silent stretch that keeps counting (at the same speed) to the end of
           the timeline. Play / pause / seek work the same in both. */
        /* music offset (owner 2026-12-20, dragged in the settings): positive = the music comes later than
           the picture and the hit sounds. The game's time is the music's time plus it */
        const audioOffset = () => Math.max(-300, Math.min(300, Number(prefs.audioOffset) || 0));
        const clock = {
            tail: null, // { base, start, running } past the music's end
            head: null, // { base, start, running } in the silence before the music (time < 0)
            musicEnd: () => (audio.duration || 0) * 1000,
            now() { return this.rawNow() + audioOffset(); },
            seekTo(ms) { this.rawSeek(ms - audioOffset()); },
            rawNow() {
                const hd = this.head;
                if (hd) {
                    const t = hd.base + (hd.running ? (performance.now() - hd.start) * (audio.playbackRate || 1) : 0);
                    if (t < 0) return t;
                    // the silence is over: the music takes over at 0
                    this.head = null;
                    audio.currentTime = 0;
                    if (hd.running) audio.play().catch(() => {});
                    return 0;
                }
                if (!this.tail) return audio.currentTime * 1000;
                const tl = this.tail;
                let t = tl.base + (tl.running ? (performance.now() - tl.start) * (audio.playbackRate || 1) : 0);
                if (t >= endMs()) { t = endMs(); if (tl.running) { tl.base = t; tl.running = false; setPlayIcon(false); } }
                return t;
            },
            running() { return this.head ? this.head.running : this.tail ? this.tail.running : !audio.paused; },
            rawSeek(ms) {
                ms = Math.max(START, Math.min(endMs(), ms));
                const d = this.musicEnd();
                const wasRunning = this.running();
                if (ms < 0) {
                    this.tail = null;
                    this.head = { base: ms, start: performance.now(), running: wasRunning };
                    if (!audio.paused) audio.pause();
                    audio.currentTime = 0;
                    setPlayIcon(wasRunning);
                    return;
                }
                const fromHead = !!this.head;
                this.head = null;
                if (fromHead && wasRunning && !(d && ms >= d - 5)) { audio.currentTime = ms / 1000; audio.play().catch(() => {}); return; }
                if (d && ms >= d - 5) {
                    this.tail = { base: ms, start: performance.now(), running: wasRunning };
                    if (!audio.paused) audio.pause();
                    audio.currentTime = d / 1000;
                    setPlayIcon(wasRunning);
                } else {
                    const fromTail = !!this.tail;
                    this.tail = null;
                    audio.currentTime = ms / 1000;
                    if (fromTail && wasRunning) audio.play().catch(() => {});
                    else if (fromTail) setPlayIcon(false);
                }
            },
            // from the very start, playing
            restart() {
                this.tail = null;
                this.head = null;
                if (START < 0) { audio.pause(); audio.currentTime = 0; this.head = { base: START, start: performance.now(), running: true }; setPlayIcon(true); }
                else { audio.currentTime = START / 1000; audio.play().catch(() => {}); }
            },
            toggle() {
                const hd = this.head;
                if (hd) {
                    if (hd.running) { hd.base = this.rawNow(); if (this.head) { hd.running = false; setPlayIcon(false); } else audio.pause(); }
                    else { hd.start = performance.now(); hd.running = true; setPlayIcon(true); }
                    return;
                }
                const tl = this.tail;
                if (tl) {
                    if (tl.running) { tl.base = this.rawNow(); tl.running = false; setPlayIcon(false); }
                    else if (this.now() >= endMs() - 1) this.restart();
                    else { tl.start = performance.now(); tl.running = true; setPlayIcon(true); }
                    return;
                }
                if (audio.paused) audio.play().catch((e) => console.warn('play blocked', e));
                else audio.pause();
            },
        };
        session.clock = clock;
        audio.addEventListener('ended', () => {
            if (!clock.tail) { clock.tail = { base: clock.musicEnd(), start: performance.now(), running: true }; setPlayIcon(true); }
        });
        // times on screen are real time: song time ÷ the mod's speed (DT 1.5, HT 0.75)
        const fmtReal = (ms) => fmt(ms / (prep.rate || 1));
        let seeking = false;
        seek.addEventListener('input', () => { seeking = true; clock.seekTo(START + (seek.value / 1000) * span()); showTip(seek.value / 1000); });
        // hover: the time under the pointer, in a bubble above it
        const tip = $('rp-seek-tip');
        function showTip(frac) {
            frac = Math.min(1, Math.max(0, frac));
            tip.textContent = fmtReal(START + frac * span());
            tip.style.left = `${frac * 100}%`;
            tip.hidden = false;
        }
        seek.addEventListener('pointermove', (e) => {
            const r = seek.getBoundingClientRect();
            showTip((e.clientX - r.left) / r.width);
        });
        seek.addEventListener('pointerleave', () => { if (!seeking) tip.hidden = true; });
        seek.addEventListener('change', () => { seeking = false; tip.hidden = true; });
        playBtn.addEventListener('click', togglePlay);
        const sounds = window.replaySounds ? window.replaySounds.soundEvents(replay.mode, map, prep) : [];
        // comboburst sounds, only with combo bursts on (osu!'s option, off by default): the skin's
        // comboburst(-N) at the milestones, or at the combos its CustomComboBurstSounds lists
        // (the Nth listed plays comboburst-N); osu! has no default sound. Not for taiko.
        // the countdown's sounds: readys, then count3s, count2s, count1s and gos on the counts
        // (a skin without those plays "count" on each, as stable)
        const cdTiming = countdownTiming(map, replay.mode);
        if (cdTiming) {
            const { go: g, beat: b } = cdTiming;
            sounds.push({ t: Math.trunc(g - 5.9 * b), names: ['readys'], vol: 1 },
                { t: g - 3 * b, names: ['count3s>count'], vol: 1 }, { t: g - 2 * b, names: ['count2s>count'], vol: 1 },
                { t: g - b, names: ['count1s>count'], vol: 1 }, { t: g, names: ['gos>count'], vol: 1 });
            sounds.sort((a, b2) => a.t - b2.t);
        }
        if (window.replaySounds && replay.mode !== 1) {
            const RS = window.replaySounds;
            const g = (savedSkins[replay.mode] && savedSkins[replay.mode].ini && savedSkins[replay.mode].ini.general) || {};
            const custom = String(g.CustomComboBurstSounds || '').split(',').map((x) => parseInt(x, 10)).filter((x) => x > 0);
            const hits = custom.length
                ? RS.comboReaching(replay.mode, prep, (c) => custom.includes(c)).map((e) => ({ t: e.t, names: [`comboburst-${custom.indexOf(e.combo)}>comboburst`] }))
                : RS.comboReaching(replay.mode, prep, (c) => RS.isMilestone(replay.mode, c)).map((e) => ({ t: e.t, names: ['comboburst>comboburst-0'] }));
            for (const e of hits) sounds.push({ ...e, vol: 1, burst: true });
            sounds.sort((a, b) => a.t - b.t);
        }
        session.mixer = window.replaySounds ? window.replaySounds.createMixer(savedSkins[replay.mode], map.samples) : null;
        if (session.mixer) session.mixer.setVolume(fxVol());
        // one cursor through a list of hit sounds; a comparison has one per player
        const makeSoundPlayer = (list) => {
        let soundAt = null, soundIdx = 0, warmed = false;
        const sounds = list;
        const loops = list.loops || [];
        const held = new Map(); // loop -> { handle, mixer } while it sounds
        const stopHeld = () => { for (const x of held.values()) x.handle.stop(); held.clear(); };
        return (t, running, pan) => {
            if (!session.mixer || (!sounds.length && !loops.length)) { stopHeld(); return; }
            if (!running || seeking || soundAt == null || t < soundAt || t - soundAt > 300) {
                // paused, seeking or jumped: start again from here without playing what was skipped
                stopHeld();
                soundAt = t;
                let lo = 0, hi = sounds.length;
                while (lo < hi) { const mid = (lo + hi) >> 1; if (sounds[mid].t <= t) lo = mid + 1; else hi = mid; }
                soundIdx = lo;
                return;
            }
            if (!warmed) { warmed = true; session.mixer.warm([...new Set(sounds.concat(loops).flatMap((s2) => s2.names))]); }
            while (soundIdx < sounds.length && sounds[soundIdx].t <= t) {
                const s2 = sounds[soundIdx++];
                // at its moment plus stable's lag, less however late this frame found it
                const lag = ((window.replaySounds && window.replaySounds.STABLE_LAG_MS) || 0) / 1000;
                if (t - s2.t < 120 && (!s2.burst || prefs.comboBurst)) session.mixer.play(s2.names, s2.vol, pan, s2.rate, lag - (t - s2.t) / 1000 / ((prep.rate || 1) * userRate));
            }
            // held sounds: start those that cover t, stop those that ended
            for (const [lp, x] of held) {
                if (t >= lp.end || t < lp.t || x.mixer !== session.mixer) { x.handle.stop(); held.delete(lp); } else if (lp.pitch) x.handle.pitch(lp.pitch(t));
            }
            for (const lp of loops) {
                if (lp.t > t) break;
                if (t < lp.end && !held.has(lp)) held.set(lp, { mixer: session.mixer, handle: session.mixer.loop(lp.names, lp.vol, pan, lp.pitch ? lp.pitch(t) : 1, (lp.end - t) / 1000 / ((prep.rate || 1) * userRate) + 0.1) });
            }
            soundAt = t;
        };
        };
        const playA = makeSoundPlayer(sounds);
        // comparing: the left player's hit sounds, the right one's, or both (left ear / right ear)
        const playSounds = (t, running) => {
            const c = session.cmp;
            const pick = c ? prefs.cmpSound || 'a' : 'a';
            const both = pick === 'both';
            playA(t, running && pick !== 'b', both ? -0.75 : 0);
            if (c && window.replaySounds) {
                if (!c.playSounds) c.playSounds = makeSoundPlayer(window.replaySounds.soundEvents(c.replay.mode, map, c.prep));
                c.playSounds(t, running && pick !== 'a', both ? 0.75 : 0);
            }
        };
        if ($('rp-speed')) { $('rp-speed').addEventListener('input', (e) => setScroll(Number(e.target.value))); setScroll(view.scroll); }
        if ($('rp-border')) $('rp-border').addEventListener('change', (e) => { prefs.border = e.target.checked; savePrefs(); });
        $('rp-board').addEventListener('change', (e) => { prefs.board = e.target.checked; savePrefs(); });
        if ($('rp-burst')) $('rp-burst').addEventListener('change', (e) => { prefs.comboBurst = e.target.checked; savePrefs(); });
        if ($('rp-ignoremap')) $('rp-ignoremap').addEventListener('change', (e) => { prefs.ignoreMapSkin = e.target.checked; view.ignoreMapSkin = e.target.checked; savePrefs(); });
        if ($('rp-bgvideo')) $('rp-bgvideo').addEventListener('change', (e) => { prefs.bgVideo = e.target.checked; savePrefs(); });
        $('rp-blur').addEventListener('input', (e) => { view.bgBlur = Number(e.target.value); prefs.bgBlur = view.bgBlur; savePrefs(); });
        if ($('rp-parallax')) $('rp-parallax').addEventListener('change', (e) => { view.parallax = prefs.parallax = e.target.checked; view._parS = null; savePrefs(); });
        $('rp-dim').addEventListener('input', (e) => { view.bgDim = Number(e.target.value); prefs.dim = view.bgDim; savePrefs(); });
        // 我的皮膚 (js/skins.js) is the one place skins are kept: the player picks from it,
        // and a skin uploaded here is added to it too
        const fillSkinPick = async () => {
            const sel = $('rp-skin-pick');
            if (!sel || typeof getAllSkins !== 'function') return;
            const list = await getAllSkins().catch(() => []);
            list.sort((a, b) => b.addedAt - a.addedAt);
            sel.innerHTML = `<option value="">${esc(L('從「我的皮膚」選'))}</option>${list.map((s) => `<option value="${s.id}">${esc(String(s.name).replace(/\.(osk|zip)$/i, ''))}</option>`).join('')}`;
            sel.hidden = !list.length;
        };
        fillSkinPick();
        $('rp-skin-pick').addEventListener('change', async (e) => {
            const id = Number(e.target.value);
            if (!id || typeof getAllSkins !== 'function') return;
            const rec = (await getAllSkins().catch(() => [])).find((s) => s.id === id);
            e.target.value = '';
            if (rec && rec.file) applySkinFile(new File([rec.file], rec.name), false);
        });
        // the desktop app: the skins in the visitor's own osu!\Skins folder, and osu!lazer's (value "lazer:<name>")
        const D = window.osuDesktop;
        if (D && D.skins) {
            Promise.all([D.skins().catch(() => []), D.lazer ? D.lazer().then((x) => (x && x.skins) || [], () => []) : []]).then(([names, lz]) => {
                const sel = $('rp-skin-osu');
                if (!sel || (!names.length && !lz.length)) return;
                const opts = (list, pre) => list.slice().sort((a, b) => a.localeCompare(b)).map((n) => `<option value="${esc(pre + n)}">${esc(n)}</option>`).join('');
                sel.insertAdjacentHTML('beforeend', lz.length
                    ? `${names.length ? `<optgroup label="osu!stable">${opts(names, '')}</optgroup>` : ''}<optgroup label="osu!lazer">${opts(lz, 'lazer:')}</optgroup>`
                    : opts(names, ''));
                sel.hidden = false;
            }).catch(() => {});
            $('rp-skin-osu').addEventListener('change', async (e) => {
                const name = e.target.value;
                e.target.value = '';
                if (!name) return;
                $('rp-skin-name').textContent = L('讀取中…');
                try {
                    // only what the player uses: images, skin.ini and sounds, packed as an .osk
                    const fromLazer = name.startsWith('lazer:');
                    const skinName = fromLazer ? name.slice(6) : name;
                    const all = fromLazer
                        ? (await D.lazerSkinFiles(skinName)).map(([f, hash]) => ({ f, url: D.lazerFileUrl(hash) }))
                        : (await D.skinFiles(skinName)).map((f) => ({ f, url: D.skinUrl(skinName, f) }));
                    const want = all.filter((x) => /\.(png|jpe?g|ini|wav|ogg|mp3)$/i.test(x.f));
                    const files = [];
                    for (let i = 0; i < want.length; i += 16) {
                        await Promise.all(want.slice(i, i + 16).map(async ({ f, url }) => {
                            const res = await fetch(url);
                            if (res.ok) files.push({ name: f, data: new Uint8Array(await res.arrayBuffer()) });
                        }));
                    }
                    if (!files.length) throw new Error('empty skin');
                    await applySkinFile(new File([window.replayFormats.writeZip(files)], `${skinName}.osk`), false);
                } catch (err) {
                    console.error('osu! skin failed', err);
                    $('rp-skin-name').textContent = L('讀不到這個皮膚');
                }
            });
        }
        async function applySkinFile(f, keep) {
            $('rp-skin-name').textContent = L('讀取中…');
            try {
                const skin = await window.replaySkin.loadSkin(f, f.name.replace(/\.(osk|zip)$/i, ''));
                view.skin = await M.skin(skin, prep);
                savedSkins[replay.mode] = skin;
                await loadRankSkin(skin);
                if (session.mixer) { session.mixer.close(); session.mixer = window.replaySounds.createMixer(skin, map.samples); session.mixer.setVolume(fxVol()); }
                await window.replaySkin.saveSkin(f, skin.name, replay.mode).catch(() => {});
                $('rp-skin-name').textContent = skin.name;
                if (keep && typeof getAllSkins === 'function' && typeof addSkinFile === 'function') {
                    const have = await getAllSkins().catch(() => []);
                    if (!have.some((s) => s.name === f.name && s.size === f.size)) { await addSkinFile(f).catch(() => {}); fillSkinPick(); }
                }
                return skin.name;
            } catch (err) {
                console.error('skin load failed', err);
                $('rp-skin-name').textContent = L('讀不到這個皮膚');
                return null;
            }
        }
        $('rp-skin-file').addEventListener('change', (e) => {
            const f = e.target.files && e.target.files[0];
            if (f) applySkinFile(f, true);
        });
        window.replayApplySkinFile = (f, keep = true) => applySkinFile(f, keep);
        window.replayFillSkinPick = fillSkinPick;
        if (window.replayRenderSync) window.replayRenderSync.mount($('rp-render-sync'));
        // two steps, so a stray click doesn't throw the visitor's skin away
        let resetArmed = null;
        $('rp-skin-reset').addEventListener('click', async (e) => {
            const btn = e.currentTarget;
            if (!resetArmed) {
                btn.textContent = L('再按一次確認');
                resetArmed = setTimeout(() => { resetArmed = null; btn.textContent = L('恢復預設'); }, 3000);
                return;
            }
            clearTimeout(resetArmed);
            resetArmed = null;
            btn.textContent = L('恢復預設');
            await window.replaySkin.clearSkin(replay.mode);
            savedSkins[replay.mode] = null;
            loadRankSkin(null);
            if (session.mixer) { session.mixer.close(); session.mixer = window.replaySounds.createMixer(null, map.samples); session.mixer.setVolume(fxVol()); }
            view.skin = null;
            $('rp-skin-name').textContent = L('預設');
        });
        audio.addEventListener('play', () => setPlayIcon(true));
        audio.addEventListener('pause', () => { if (!clock.tail && !clock.head) setPlayIcon(false); });
        audio.addEventListener('loadedmetadata', () => { durEl.textContent = fmtReal(endMs()); $('rp-seek-end').textContent = fmtReal(endMs()); });
        /* The replay starts at the start of the song (START, above), as stable plays it, so
           the intro is heard (the user: skipping straight to the notes felt too fast). A long
           intro gets the skip button, as in the game (lazer's rule): it shows while the point
           2 s before the first note is more than 1 s away, and jumps there. The visitor
           chooses; nothing skips by itself. In the game view it is the skin's play-skip image
           in the bottom-right corner (the button lies over it, invisible); a skin without one,
           or the info view, gets the plain button. */
        const skipTo = first - 2000 * (prep.rate || 1);
        // (not for a moment: a skip that would show under a second isn't offered)
        const skipUntil = skipTo - 1000 * (prep.rate || 1) - START >= 1000 ? skipTo - 1000 * (prep.rate || 1) : -Infinity;
        const skipBtn = $('rp-skip');
        // (the click stays on the button: the stage behind it would pause the replay)
        skipBtn.addEventListener('click', (e) => { e.stopPropagation(); clock.seekTo(skipTo); skipBtn.hidden = true; });
        // the skin's skip image, bottom right, fading in and out over 200 ms; returns whether it drew
        const drawSkip = (c, v, t) => {
            const sk = (v.hud === 'game' || v.hud === 'custom') && v.hudSkin && v.hudSkin.skip;
            if (!sk || t >= skipUntil) return false;
            const a = Math.min(1, (t - START) / 200, (skipUntil - t) / 200);
            const fr = sk.frames[Math.floor((((t - START) / 1000) * sk.fps)) % sk.frames.length];
            const u = v.h / 768;
            const w = fr.bmp.width * fr.s * u, h = fr.bmp.height * fr.s * u;
            c.save();
            c.globalAlpha = Math.max(0, a);
            c.drawImage(fr.bmp, v.w - w, v.h - h, w, h);
            if (skipBtn.matches(':hover')) { c.globalCompositeOperation = 'lighter'; c.globalAlpha = Math.max(0, a) * 0.25; c.drawImage(fr.bmp, v.w - w, v.h - h, w, h); }
            c.restore();
            // the (invisible) button over the image, in the stage's own proportions
            const st = skipBtn.style;
            st.width = `${(w / v.w) * 100}%`; st.height = `${(h / v.h) * 100}%`;
            return true;
        };
        audio.addEventListener('loadedmetadata', () => {
            if (startAt) { clock.seekTo(startAt); startAt = 0; return; }
            if (START < 0) clock.seekTo(START); else audio.currentTime = START / 1000;
        }, { once: true });

        // the results: after the last object (as the game does); going back before it hides them
        const resultsEl = $('rp-results');
        /* The way out, as osu! (and mania-tracker) do it, timed on its own clock
           so it finishes even when the song stops right after the last note:
             0–500 ms after the last object (+0.4 s): the play fades out, the background brightens;
             then the background alone; 1.9–2.4 s: it fades to black;
             2.4–3.0 s: the ranking screen fades in. */
        const OUTRO = { fade: 500, black: 1900, rank: 2400, rankIn: 600 };
        const outroAt = prep.lastTime + 400 * (prep.rate || 1);
        let resultsDismissed = false;
        const bgOnly = (alpha) => {
            if (alpha <= 0) return;
            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.fillStyle = '#000';
            ctx.fillRect(0, 0, view.w, view.h);
            if (bg) {
                const sc = Math.max(view.w / bg.width, view.h / bg.height);
                ctx.globalAlpha = alpha * Math.min(1, 1 - view.bgDim * 0.4 + 0.2);
                ctx.drawImage(bg, (view.w - bg.width * sc) / 2, (view.h - bg.height * sc) / 2, bg.width * sc, bg.height * sc);
            }
            ctx.restore();
        };
        const blackOver = (alpha) => {
            if (alpha <= 0) return;
            ctx.save();
            ctx.globalAlpha = Math.min(1, alpha);
            ctx.fillStyle = '#000';
            ctx.fillRect(0, 0, view.w, view.h);
            ctx.restore();
        };
        $('rp-res-hide').addEventListener('click', () => { resultsDismissed = true; resultsEl.hidden = true; });
        $('rp-res-again').addEventListener('click', () => {
            resultsDismissed = false;
            resultsEl.hidden = true;
            clock.restart();
        });
        // the combo at the bottom left, in the skin's font where it has one;
        // once it has broken, the best so far sits above it
        const comboFont = () => {
            const sk = view.skin || prep.defaultSkin;
            if (!sk) return null;
            if (sk.comboFont) return sk.comboFont;
            if (sk.comboDigits) return { digits: sk.comboDigits, x: null, overlap: sk.comboOverlap || 0 };
            return null;
        };
        // a comparison screen's judgement counts and UR, as on the single-player screen's
        // right-hand panel: under the mod icons (taiko: under the lane, clear of the notes)
        function drawSideCounts(st2, x, y, vw, vh) {
            const counts = st2.counts || {};
            const rows = JUDGES.map((j) => [L(M.labels[j] || j), String(counts[j] || 0), R.JUDGE_COLOR[j]]);
            if (M.ur) rows.push(['UR', String(Math.round(st2.ur || 0)), '#8bd5ff']);
            const rh = Math.max(13, vh * 0.042);
            ctx.save();
            ctx.font = `800 ${Math.round(rh * 0.66)}px system-ui, sans-serif`;
            const labW = Math.max(...rows.map((r) => ctx.measureText(r[0]).width));
            const valW = Math.max(ctx.measureText('0000').width, ...rows.map((r) => ctx.measureText(r[1]).width));
            const pad = rh * 0.45, gap = rh * 1.1;
            const bw = labW + gap + valW + pad * 2, bh = rows.length * rh + pad * 2;
            const modsBottom = vh * 0.135 + 12 + Math.max(22, Math.min(40, vh * 0.06)) + 10;
            const by = y + (replay.mode === 1 ? vh * 0.57 : modsBottom);
            const bx = x + vw - 10 - bw;
            ctx.fillStyle = 'rgba(0,0,0,0.55)';
            ctx.beginPath(); ctx.roundRect ? ctx.roundRect(bx, by, bw, bh, rh * 0.35) : ctx.rect(bx, by, bw, bh); ctx.fill();
            ctx.textBaseline = 'middle';
            rows.forEach(([lab, val, col], k) => {
                const cy = by + pad + rh * (k + 0.5);
                ctx.textAlign = 'left'; ctx.fillStyle = col; ctx.fillText(lab, bx + pad, cy);
                ctx.textAlign = 'right'; ctx.fillStyle = '#fff'; ctx.fillText(val, bx + bw - pad, cy);
            });
            ctx.restore();
        }
        // one bump state per screen ('main', or 'a' / 'b' in a comparison)
        const comboAnim = {};
        // the HUD's own animations (combo pop, rolling score) run on this clock: real time when watching,
        // the video's time while 🎬 records (frames are not made in real time)
        let hudClock = () => performance.now();
        function drawCombo(st, h = view.h, key = 'main') {
            const combo = st.combo || 0, best = st.best || 0;
            const an = comboAnim[key] || (comboAnim[key] = { shown: 0, at: 0, hist: [{ at: -1e9, v: 0 }] });
            const now0 = hudClock();
            if (combo !== an.shown) {
                if (combo > an.shown) { an.at = now0; an.hist.push({ at: now0, v: combo }); }
                else an.hist = [{ at: -1e9, v: combo }]; // a break or a seek back: straight to it
                an.shown = combo;
                if (an.hist.length > 40) an.hist.splice(0, an.hist.length - 40);
            }
            const comboShownAt = an.at;
            const bump = 1 + 0.12 * Math.max(0, 1 - (now0 - comboShownAt) / 120);
            const cf0 = comboFont();
            // 遊戲畫面: as stable, the skin's digits at 1.36x (in 768-tall screen pixels), in the
            // bottom-left corner (measured from stable's footage); 資訊模式 keeps its own size
            const game = view.hud === 'game';
            const uu = h / 768;
            const ch = game ? (cf0 ? cf0.digits[0].bmp.height * cf0.digits[0].s * 1.36 * uu : h * 0.085) : h * 0.065;
            const base = game ? h - 1.5 * uu : h - 16;
            const left = game ? 5 * uu : 14;
            ctx.save();
            ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 6;
            const cf = comboFont();
            const drawNum = (text, size, y, alpha) => {
                ctx.globalAlpha = alpha;
                if (cf) {
                    const kk = size / (cf.digits[0].bmp.height * cf.digits[0].s);
                    let dx = left;
                    for (const ch2 of text) {
                        if (ch2 === 'x') {
                            if (cf.x) { const gw = cf.x.bmp.width * cf.x.s * kk, gh = cf.x.bmp.height * cf.x.s * kk; ctx.drawImage(cf.x.bmp, dx, y - gh, gw, gh); dx += gw; }
                            // no "x" in the skin's combo font: stable / lazer draw none (a missing glyph is
                            // skipped). 資訊模式 keeps a plain x
                            else if (!game) { ctx.fillStyle = '#fff'; ctx.font = `700 ${Math.round(size * 0.7)}px system-ui, sans-serif`; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom'; ctx.fillText('x', dx + 2, y); }
                            continue;
                        }
                        const g = cf.digits[Number(ch2)];
                        const gw = g.bmp.width * g.s * kk, gh = g.bmp.height * g.s * kk;
                        ctx.drawImage(g.bmp, dx, y - gh, gw, gh);
                        dx += gw - (cf.overlap || 0) * kk;
                    }
                } else {
                    ctx.fillStyle = '#fff'; ctx.font = `700 ${Math.round(size)}px system-ui, sans-serif`; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
                    ctx.fillText(text, left, y);
                }
            };
            if (game) {
                /* stable's combo counter (lazer's LegacyDefaultComboCounter, 2026-12-14 friends' request): a new combo
                   first shows as a copy at 1.56x that shrinks to 1x while fading from 0.6 over 300 ms; when that is done
                   the counter itself turns to it with a small bump (1 -> 1.1 -> 1 over 100 ms) */
                const POP = 300;
                let k0 = 0;
                for (let k = an.hist.length - 1; k >= 0; k--) if (an.hist[k].at <= now0 - POP) { k0 = k; break; }
                const settled = an.hist[k0];
                const sinceSet = now0 - (settled.at + POP);
                const sb = sinceSet < 50 ? 1 + 0.1 * (sinceSet / 50) : sinceSet < 100 ? 1.1 - 0.1 * ((sinceSet - 50) / 50) : 1;
                if (settled.v > 0) drawNum(`${settled.v}x`, ch * sb, base, 1);
                const pop = an.hist[an.hist.length - 1];
                const pd = now0 - pop.at;
                if (pop.v > 0 && pd < POP && an.hist.length - 1 > k0) {
                    const q = 1 - Math.pow(1 - pd / POP, 3);
                    drawNum(`${pop.v}x`, ch * (1.56 - 0.56 * q), base, 0.6 * (1 - pd / POP));
                }
            } else if (combo > 0) drawNum(`${combo}x`, ch * bump, base, 1);
            if (best > combo && !game) {
                // the best combo so far, smaller, above (stable shows none)
                ctx.globalAlpha = 0.85;
                ctx.fillStyle = 'rgba(255,255,255,0.8)';
                ctx.font = `800 ${Math.round(ch * 0.32)}px system-ui, sans-serif`;
                ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
                const y = base - (combo > 0 ? ch * 1.08 : 0);
                ctx.fillText(L('最大連擊'), 16, y - ch * 0.5);
                drawNum(`${best}x`, ch * 0.5, y, 0.85);
            }
            ctx.restore();
        }

        /* The playfield border (standard and catch; taiko's lane and mania's stage
           are their own frame): a thin outline round where the notes can be, the
           area outside a little darker, as danser draws it. Same geometry as
           std.js / catch.js. */
        function fieldBounds(v) {
            const { w, h } = v;
            let x0, x1, y0, y1;
            if (replay.mode === 0) {
                const k = Math.min((h * 0.8) / 384, (w * 0.92) / 512);
                const R = (prep.radius || 32) * k;
                const ox = (w - 512 * k) / 2, oy = (h - 384 * k) / 2 + 8 * k; // as std.js: 8 below the middle
                x0 = ox - R; x1 = ox + 512 * k + R; y0 = Math.max(1, oy - R); y1 = Math.min(h - 1, oy + 384 * k + R);
            } else if (replay.mode === 2) {
                const k = Math.min(h / 480, (w * 0.96) / 592);
                const ox = (w - 512 * k) / 2;
                x0 = ox - 24 * k; x1 = ox + 512 * k + 24 * k; y0 = 1; y1 = h - 1;
            } else return null;
            return { x0, x1, y0, y1 };
        }
        function drawFieldBorder(c, v) {
            const fb = fieldBounds(v);
            if (!fb) return;
            const { w, h } = v;
            const { x0, x1, y0, y1 } = fb;
            c.save();
            c.fillStyle = 'rgba(0,0,0,0.28)';
            c.fillRect(0, 0, x0, h); c.fillRect(x1, 0, w - x1, h);
            if (y0 > 1) { c.fillRect(x0, 0, x1 - x0, y0); c.fillRect(x0, y1, x1 - x0, h - y1); }
            c.strokeStyle = 'rgba(255,255,255,0.45)';
            c.lineWidth = Math.max(1, h / 540);
            c.strokeRect(Math.round(x0) + 0.5, Math.round(y0) + 0.5, Math.round(x1 - x0), Math.round(y1 - y0));
            c.restore();
        }

        /* The map's global top 50 down the left side, with this play's score
           climbing through it as it goes (as in-game / danser): #1 always, then the
           places just above the player. The player's own scores on the board are
           left out. */
        let mapScoresP = null;
        function mapScores() {
            if (!mapScoresP) {
                const modeName = ['osu', 'taiko', 'fruits', 'mania'][replay.mode];
                mapScoresP = fetch(`/.netlify/functions/replay-scores?b=${encodeURIComponent(bm.beatmap_id)}&mode=${modeName}`)
                    .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))));
                mapScoresP.catch(() => { mapScoresP = null; });
            }
            return mapScoresP;
        }
        let board = null; // [{ name, score, combo }], best first
        const liveScore = scoreTimeline(replay.mode, prep, replay.score);
        const boardP = mapScores().then((d) => {
            const me = String(replay.player || '').toLowerCase();
            // the board in the replay's own kind of score: stable's (millions, combo-
            // weighted) or lazer's standardised (up to ~1M); scores without that kind
            // are left out rather than mixed in
            const big = (Number(replay.score) || 0) > 1.2e6;
            const pick = (s) => {
                if (big) return Number(s.legacy) || (Number(s.score) > 1.2e6 ? Number(s.score) : 0);
                return Number(s.total) || (Number(s.score) <= 1.2e6 ? Number(s.score) : 0);
            };
            board = (d.scores || []).filter((s) => s.user && s.user.name.toLowerCase() !== me)
                .map((s) => ({ name: s.user.name, score: pick(s), combo: Number(s.combo) || 0 }))
                .filter((e) => e.score > 0)
                .sort((a, b) => b.score - a.score);
        }).catch(() => { board = []; });
        /* 自訂 (the visitor's own layout, js/replay/hud.js, loaded the first time it is needed). It
           starts once the leaderboard is in (or after 3 s without it), since its parts read it once. */
        const mySession = session;
        let hudScriptP = null;
        const loadHud = () => {
            const load = (src) => new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = src; sc.onload = res; sc.onerror = () => rej(new Error(src)); document.head.appendChild(sc); });
            hudScriptP = hudScriptP || (window.replayHud ? Promise.resolve() : load('js/replay/hud-strings.js').then(() => load('js/replay/hud.js')).catch((err) => { hudScriptP = null; throw err; }));
            return hudScriptP;
        };
        function startOwnHud() {
            if (view.hud !== 'custom' || session !== mySession || session.cmp) return;
            Promise.all([loadHud(), Promise.race([boardP, new Promise((r) => setTimeout(r, 3000))])]).then(() => {
                if (view.hud !== 'custom' || session !== mySession || session.cmp) return;
                window.replayHud.start({ prep, map, clock, session, bm, audioUrl, stage: $('rp-stage'), live: (t) => liveScore(t), board: () => board, hp: (t) => { try { return hpAt(t); } catch { return 1; } } }); // (hpAt is set further down this function)
            }).catch((err) => console.warn('replay hud', err));
        }
        startOwnHud();
        /* the leaderboard's rows at time t, sliding as in osu!stable when the player passes
           someone: each row eases toward its new place (the user's footage: 63% of the way in
           260 ms, settled after about a second), the player's row drawn last. Rows: the top
           ones, or the first plus the ones just above the player once it is further down. */
        let boardCross = null, boardCrossFor = null;
        function boardRows(t, pos, nRows, me) {
            if (boardCrossFor !== board) {
                boardCrossFor = board;
                // when the player goes past each entry, and the list of passes in time order
                boardCross = board.map((e) => liveScore.firstAbove(e.score)).map((tc, j) => ({ tc, j })).filter((x) => Number.isFinite(x.tc)).sort((a, b) => a.tc - b.tc);
            }
            const n = board.length;
            const posAt = (k) => n - k; // places above after the first k passes
            const slotOf = (j, p) => {
                if (p < nRows) return j < 0 ? p : j < p ? j : j + 1;
                const s0 = p - (nRows - 2);
                if (j < 0) return nRows - 1;
                if (j === 0) return 0;
                return j < p ? j - s0 + 1 : j - s0 + 2;
            };
            const TAU = 260, SPAN = 2500;
            // passes up to t; the recent ones still move the rows
            let k = 0;
            while (k < boardCross.length && boardCross[k].tc <= t) k++;
            let k0 = k;
            while (k0 > 0 && t - boardCross[k0 - 1].tc < SPAN) k0--;
            const slotAt = (j) => {
                let s = slotOf(j, posAt(k0));
                for (let i = k0; i < k; i++) s += (slotOf(j, posAt(i + 1)) - slotOf(j, posAt(i))) * (1 - Math.exp(-(t - boardCross[i].tc) / TAU));
                return s;
            };
            const windowed = pos >= nRows;
            const out = [];
            // (the first entry last, so rows coming in from under it, once the board shows only
            // the first and those just above the player, stay behind it as they fade in)
            for (let j = n - 1; j >= 0; j--) {
                const slot = slotAt(j);
                const lo = windowed && j !== 0 ? (slot - 0.5) * 2 : slot + 1;
                const alpha = Math.max(0, Math.min(1, lo, nRows - slot));
                if (alpha > 0.01) out.push({ ...board[j], rank: j < pos ? j + 1 : j + 2, slot, alpha });
            }
            out.push({ ...me, rank: pos + 1, slot: slotAt(-1), alpha: 1, passedAt: k > 0 ? boardCross[k - 1].tc : null });
            return out;
        }

        function drawBoard(c, v, t, st2 = {}) {
            if (!board) return;
            const { w, h } = v;
            const nRows = replay.mode === 1 ? 5 : 6;
            const score = liveScore(t);
            const pos = board.filter((e) => e.score > score).length; // places above the player
            const me = { name: replay.player, score, combo: st2.best || st2.combo || 0, me: true };
            const rows = boardRows(t, pos, nRows, me);
            if (v.hud === 'game') {
                // (a phone held upright has no room beside the play for it)
                if (w < h) return;
                // as stable: no boxes, a dark fade behind each entry, its place large and faint
                const rh = h * 0.074, rw = h * 0.2;
                // stable's height for each mode (taiko: under the lane)
                const y0 = h * [0.42, 0.575, 0.22, 0.29][replay.mode];
                c.save();
                c.textBaseline = 'alphabetic';
                for (const r of rows) {
                    const y = y0 + r.slot * rh;
                    c.globalAlpha = r.alpha;
                    const g = c.createLinearGradient(0, 0, rw * 1.15, 0);
                    g.addColorStop(0, r.me ? 'rgba(40,40,60,0.55)' : 'rgba(0,0,0,0.42)');
                    g.addColorStop(1, 'rgba(0,0,0,0)');
                    c.fillStyle = g; c.fillRect(0, y, rw * 1.15, rh * 0.92);
                    c.textAlign = 'right'; c.fillStyle = 'rgba(255,255,255,0.13)';
                    c.font = `700 ${Math.round(rh * 0.8)}px system-ui, sans-serif`;
                    const rankText = r.me && pos >= board.length && board.length >= 50 ? '' : String(r.rank);
                    c.fillText(rankText, rw * 1.1, y + rh * 0.78);
                    c.shadowColor = 'rgba(0,0,0,0.7)'; c.shadowBlur = 3;
                    c.textAlign = 'left'; c.fillStyle = r.me ? '#fff' : 'rgba(255,255,255,0.85)';
                    c.font = `400 ${Math.round(rh * 0.34)}px system-ui, sans-serif`;
                    let name = r.name || '';
                    while (name.length > 1 && c.measureText(name).width > rw - 8) name = name.slice(0, -1);
                    if (name !== r.name) name = name.slice(0, -1) + '…';
                    c.fillText(name, 4, y + rh * 0.38);
                    // the score white, the combo cyan: in the skin's scoreentry font when it has one
                    c.shadowBlur = 0;
                    const u768 = h / 768, e0 = view.rankSkin && view.rankSkin.entry && view.rankSkin.entry['0'];
                    const top = y + rh * 0.76 - rh * 0.085 - (e0 ? (e0.bmp.height * e0.s * u768) / 2 : 0);
                    if (drawEntryText(c, r.score.toLocaleString('en-US'), 4, top, u768, 'left') < 0) {
                        c.shadowBlur = 3;
                        c.font = `400 ${Math.round(rh * 0.24)}px system-ui, sans-serif`;
                        c.fillStyle = r.me ? '#fff' : 'rgba(255,255,255,0.8)';
                        c.fillText(r.score.toLocaleString('en-US'), 4, y + rh * 0.76);
                        c.textAlign = 'right'; c.fillStyle = '#80c9e8';
                        c.fillText(`${r.combo.toLocaleString('en-US')}x`, rw, y + rh * 0.76);
                    } else drawEntryText(c, `${r.combo.toLocaleString('en-US')}x`, rw, top, u768, 'right', 'rgb(128,201,232)');
                    c.shadowBlur = 0;
                    // passing someone: the skin's scoreboard-explosion-2 shoots out to the right from
                    // the entry's left edge and -1 swells behind it, both additive (the user's stable
                    // footage: out to ~5x in 200 ms, gone after ~350 ms)
                    if (r.me && r.passedAt != null && view.rankSkin) {
                        const dt = t - r.passedAt;
                        const ex2 = view.rankSkin['scoreboard-explosion-2'], ex1 = view.rankSkin['scoreboard-explosion-1'];
                        const cy = y + rh * 0.7;
                        const glow = (im, len, wid, a) => {
                            if (!im || im.blank || a <= 0) return;
                            const iw = im.bmp.width * im.s * u768 * len, ih = im.bmp.height * im.s * u768 * wid;
                            c.globalAlpha = a;
                            c.drawImage(im.bmp, 0, cy - ih / 2, iw, ih);
                        };
                        if (dt >= 0 && dt < 500) {
                            c.save();
                            c.globalCompositeOperation = 'lighter';
                            const q = 1 - Math.pow(1 - Math.min(1, dt / 200), 3);
                            glow(ex2, 1 + 4 * q, 0.9 + 0.2 * q, 1 - dt / 350);
                            const q1 = 1 - Math.pow(1 - Math.min(1, dt / 500), 3);
                            glow(ex1, 0.9, 1 + 0.3 * q1, 0.8 * (1 - dt / 450));
                            c.restore();
                        }
                    }
                }
                c.restore();
                return;
            }
            const fb = fieldBounds(v);
            // left of the field's border (standard / catch), so the two frames don't overlap
            const rw = Math.max(96, Math.min(230, w * 0.15, fb ? fb.x0 - 16 : 230)), rh = Math.max(24, Math.min(h * 0.05, rw * 0.26));
            const x = 8;
            // below the info card's corner (the player) and the lane (taiko)
            const shown = Math.min(nRows, board.length + 1);
            const y0 = replay.mode === 1 ? h * 0.575 : Math.max(h * 0.42, (h - shown * (rh + 3)) / 2);
            c.save();
            c.textBaseline = 'alphabetic';
            for (const r of rows) {
                const y = y0 + r.slot * (rh + 3);
                c.globalAlpha = r.alpha;
                c.fillStyle = r.me ? 'rgba(244,114,182,0.38)' : 'rgba(0,0,0,0.42)';
                c.beginPath(); c.roundRect ? c.roundRect(x, y, rw, rh, rh * 0.18) : c.rect(x, y, rw, rh); c.fill();
                if (r.me) { c.strokeStyle = 'rgba(255,255,255,0.7)'; c.lineWidth = 1; c.stroke(); }
                const pad = rh * 0.16;
                // line 1: the name, and the place small at the right
                c.textAlign = 'right'; c.fillStyle = 'rgba(255,255,255,0.55)';
                c.font = `700 ${Math.round(rh * 0.34)}px system-ui, sans-serif`;
                const rankText = `#${r.me && pos >= board.length && board.length >= 50 ? '50+' : r.rank}`;
                c.fillText(rankText, x + rw - pad, y + rh * 0.44);
                const rankW = c.measureText(rankText).width;
                c.textAlign = 'left'; c.fillStyle = '#fff';
                c.font = `700 ${Math.round(rh * 0.4)}px system-ui, sans-serif`;
                let name = r.name || '';
                const maxW = rw - pad * 3 - rankW;
                while (name.length > 1 && c.measureText(name).width > maxW) name = name.slice(0, -1);
                if (name !== r.name) name = name.slice(0, -1) + '…';
                c.fillText(name, x + pad, y + rh * 0.44);
                // line 2: the score at the left, the combo at the right
                c.font = `600 ${Math.round(rh * 0.32)}px system-ui, sans-serif`;
                c.fillStyle = 'rgba(255,255,255,0.85)';
                c.fillText(r.score.toLocaleString(), x + pad, y + rh * 0.86);
                c.textAlign = 'right'; c.fillStyle = '#7fd3ff';
                c.font = `800 ${Math.round(rh * 0.32)}px system-ui, sans-serif`;
                c.fillText(`${r.combo.toLocaleString()}x`, x + rw - pad, y + rh * 0.86);
            }
            c.restore();
        }

        /* 遊戲畫面 (the default view): the HUD as osu!stable draws it when
           watching a replay, in the visitor's skin where it has the parts:
           the health bar top left, the score and accuracy top right in the
           skin's score font, the "REPLAY MODE - Watching ..." line running
           across under them, the mod icons below. Drawn on the canvas, so a
           recorded video has it too. */
        const hpOf = (lb) => (t) => {
            if (!lb.length) return 1;
            if (t <= lb[0].t) return lb[0].hp;
            let lo = 0, hi = lb.length - 1;
            while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (lb[mid].t <= t) lo = mid; else hi = mid - 1; }
            const a = lb[lo], b = lb[Math.min(lo + 1, lb.length - 1)];
            return b.t > a.t ? a.hp + (b.hp - a.hp) * Math.min(1, (t - a.t) / (b.t - a.t)) : a.hp;
        };
        const hpAt = hpOf(lifeBar);
        // each break: sectionpass / sectionfail by the health as it starts, and the sign
        // taiko has no section pass / fail in breaks (its bar starts empty and only decides pass / fail at the end)
        const sections = replay.mode !== 1 && window.replaySounds && window.replaySounds.breakSections ? window.replaySounds.breakSections(map, hpAt) : [];
        if (sections.length) {
            for (const s of sections) sounds.push({ t: s.sound, names: [s.pass ? 'sectionpass' : 'sectionfail'], vol: 1 });
            sounds.sort((a, b) => a.t - b.t);
        }
        /* failsound: a play that failed (its own life bar, from the game, hits 0 without
           NoFail, and the replay stops before the map ends) plays the skin's failsound there */
        {
            const own = String(replay.lifeBar || '').split(',').filter(Boolean).length >= 2;
            const lastFrame = replay.frames && replay.frames.length ? replay.frames.reduce((a, f) => Math.max(a, f.t ?? f.time ?? 0), 0) : Infinity;
            const zero = own && !(replay.mods & 1) ? lifeBar.find((x) => x.hp <= 0.001) : null;
            if (zero && lastFrame < prep.lastTime - 500) {
                sounds.push({ t: zero.t, names: ['failsound'], vol: 1 });
                sounds.sort((a, b) => a.t - b.t);
            }
        }
        // section-pass / section-fail in the middle of the screen, blinking in as stable's 2015
        // client: pass on at 20 ms, off 100, on 160, off 230, on 280; fail on at 130, off 230,
        // on 280; both fade out from 1280 over 200 ms
        function drawSection(c, v, t, u, list = sections) {
            const hs = view.hudSkin;
            for (const s of list) {
                const dt = t - s.t;
                if (dt < 0 || dt > 1480) continue;
                const img = hs && hs[s.pass ? 'section-pass' : 'section-fail'];
                if (!img) return;
                const on = s.pass ? (dt >= 20 && dt < 100) || (dt >= 160 && dt < 230) || dt >= 280 : (dt >= 130 && dt < 230) || dt >= 280;
                if (on) {
                    c.globalAlpha = dt > 1280 ? Math.max(0, 1 - (dt - 1280) / 200) : 1;
                    const iw = img.bmp.width * img.s * u, ih = img.bmp.height * img.s * u;
                    c.drawImage(img.bmp, (v.w - iw) / 2, (v.h - ih) / 2, iw, ih);
                    c.globalAlpha = 1;
                }
                return;
            }
        }
        // the mods shown in the HUD for a replay's mod bits (NC over DT, PF over SD)
        const hudModsOf = (bits) => {
            const list = replayModList(bits);
            return list.filter((m) => m !== 'NM' && !(m === 'DT' && list.includes('NC')) && !(m === 'SD' && list.includes('PF')));
        };
        const hudMods = hudModsOf(replay.mods);
        // the mods the skin has no icon for: osu!stable's default icon (from the osu! wiki,
        // assets/osu-resources/mods-stable), else the site's own badge (loaded when first needed)
        const hudModFallback = {};
        const modFallback = (m) => {
            if (hudModFallback[m]) return hudModFallback[m];
            const im = new Image();
            const file = window.replaySkin && window.replaySkin.HUD_MOD_FILE[m];
            im.onerror = () => { im.onerror = null; im.dataset.badge = '1'; im.src = `assets/discord-emoji/m_${m.toLowerCase()}.png`; };
            if (file) im.src = `assets/osu-resources/mods-stable/hd/selection-mod-${file}.webp`; // three times the game's size
            else im.onerror();
            hudModFallback[m] = im;
            return im;
        };
        hudMods.forEach(modFallback);
        // what the 遊戲畫面 HUD shows for a player (the main one; a comparison adds its own)
        const hudA = { prep, hp: hpAt, score: liveScore, mods: hudMods, sections };
        /* A glyph's drawn part, left to right (in its own pixels). Some skins use an
           invisible glyph as a spacer to push the line elsewhere (the user's mania skin:
           score-percent.png is 1120 wide and nowhere more than 1/255 opaque, which in
           stable puts the accuracy beside the stage). The user asked for the accuracy under
           the score, so an invisible glyph takes no room, and a transparent margin wider
           than the glyph is tall is dropped; ordinary padding is kept. */
        const glyphSpan = new WeakMap();
        function spanOf(bmp) {
            let sp = glyphSpan.get(bmp);
            if (sp) return sp;
            sp = { x0: 0, x1: bmp.width };
            try {
                const oc = new OffscreenCanvas(bmp.width, bmp.height);
                const og = oc.getContext('2d');
                og.drawImage(bmp, 0, 0);
                const d = og.getImageData(0, 0, bmp.width, bmp.height).data;
                let l = bmp.width, r = -1;
                for (let yy = 0; yy < bmp.height; yy++) for (let xx = 0; xx < bmp.width; xx++) if (d[(yy * bmp.width + xx) * 4 + 3] > 8) { if (xx < l) l = xx; if (xx > r) r = xx; }
                if (r < l) sp.x1 = 0; // nothing to see: a spacer
                else {
                    if (l > bmp.height) sp.x0 = l;
                    if (bmp.width - 1 - r > bmp.height) sp.x1 = r + 1;
                }
            } catch { /* keep the whole glyph */ }
            glyphSpan.set(bmp, sp);
            return sp;
        }
        /* a line in the skin's scoreentry font (the leaderboard), its glyphs at their own size
           in stable's 768-tall space (u768), tinted (multiplied) by colour; its left edge at x
           ('left') or its right ('right'). Returns the width, or -1 when the skin has no such font. */
        const entryTint = new WeakMap();
        function drawEntryText(c, text, x, y, u768, align = 'left', colour = null) {
            const en = view.rankSkin && view.rankSkin.entry;
            if (!en) return -1;
            const parts = [...text].map((ch) => en[ch === '.' ? 'dot' : ch === ',' ? 'comma' : ch === '%' ? 'percent' : ch]).filter(Boolean);
            const total = parts.reduce((a, g) => a + g.bmp.width * g.s * u768, 0);
            let dx = align === 'right' ? x - total : align === 'center' ? x - total / 2 : x;
            for (const g of parts) {
                let src = g.bmp;
                if (colour) {
                    let m = entryTint.get(g.bmp);
                    if (!m) { m = new Map(); entryTint.set(g.bmp, m); }
                    src = m.get(colour);
                    if (!src) {
                        src = document.createElement('canvas');
                        src.width = g.bmp.width; src.height = g.bmp.height;
                        const gc = src.getContext('2d');
                        gc.drawImage(g.bmp, 0, 0);
                        gc.globalCompositeOperation = 'multiply'; gc.fillStyle = colour; gc.fillRect(0, 0, src.width, src.height);
                        gc.globalCompositeOperation = 'destination-in'; gc.drawImage(g.bmp, 0, 0);
                        m.set(colour, src);
                    }
                }
                const gw = g.bmp.width * g.s * u768, gh = g.bmp.height * g.s * u768;
                c.drawImage(src, dx, y, gw, gh);
                dx += gw;
            }
            return total;
        }
        window.__replayEntryText = drawEntryText;
        // a line of the skin's score font, its right edge at x (align 'right') or its left (align 'left')
        /* the key overlay on the right for catch and taiko (owner 2026-12-14, visitors asked; osu! has its own in std.js,
           mania shows its keys on the stage). As lazer reads a stable replay: catch Left / Right from which way the
           catcher moved since the last frame, Dash from its key; taiko the four drum keys (rim = kat, centre = don).
           Each key lit while held, with how many times it was pressed. Where stable puts osu!'s (768-tall screen:
           24 px in from the right, the keys at heights 350 / 398 / 446 / 492). */
        const keyTrack = (() => {
            const fr = (replay.frames || []).filter((x) => x && Number.isFinite(x.t ?? x.time));
            if (replay.mode !== 1 && replay.mode !== 2 || !fr.length) return null;
            const keys = replay.mode === 2
                ? [{ label: 'L', col: '#ffde00' }, { label: 'R', col: '#ffde00' }, { label: 'D', col: '#f8009e' }]
                : [{ label: 'LK', col: '#448dab', bit: 2 }, { label: 'LD', col: '#eb452b', bit: 1 }, { label: 'RD', col: '#eb452b', bit: 4 }, { label: 'RK', col: '#448dab', bit: 8 }];
            const times = [], states = [], press = keys.map(() => []);
            let prevX = null, prev = 0;
            for (const x of fr) {
                const tt = x.t ?? x.time;
                let st = 0;
                if (replay.mode === 2) {
                    if (prevX != null && x.x < prevX) st |= 1;
                    if (prevX != null && x.x > prevX) st |= 2;
                    if (x.keys & 1) st |= 4;
                    prevX = x.x;
                } else keys.forEach((k, i) => { if (x.keys & k.bit) st |= 1 << i; });
                keys.forEach((k, i) => { if ((st & (1 << i)) && !(prev & (1 << i))) press[i].push(tt); });
                times.push(tt); states.push(st); prev = st;
            }
            return { keys, times, states, press };
        })();
        function drawKeyOverlay(c, w, h, t) {
            const kt = keyTrack;
            if (!kt) return;
            const find = (arr) => { let lo = 0, hi = arr.length - 1, n = 0; while (lo <= hi) { const mid = (lo + hi) >> 1; if (arr[mid] <= t) { n = mid + 1; lo = mid + 1; } else hi = mid - 1; } return n; };
            const fi = find(kt.times) - 1;
            const st = fi >= 0 ? kt.states[fi] : 0;
            const g = h / 768, size = 46 * g, x0 = w - 24 * g;
            // taiko: under the lane (at stable's place, 350.., the top key covered the lane's right end; the owner 2026-12-20)
            const ys = replay.mode === 1 ? [452, 500, 548, 596] : [350, 398, 446, 492];
            c.save();
            kt.keys.forEach((k, i) => {
                const on = !!(st & (1 << i));
                const n = find(kt.press[i]);
                const sc = on ? 0.92 : 1, sz = size * sc, y = ys[i] * g;
                c.fillStyle = on ? k.col : 'rgba(20,20,24,0.75)';
                c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = Math.max(1, g * 1.5);
                c.beginPath();
                if (c.roundRect) c.roundRect(x0 - sz / 2, y - sz / 2, sz, sz, 6 * g); else c.rect(x0 - sz / 2, y - sz / 2, sz, sz);
                c.fill(); c.stroke();
                c.fillStyle = on ? '#111' : '#fff';
                c.font = `700 ${Math.round(size * (n > 999 ? 0.3 : 0.36))}px system-ui, sans-serif`;
                c.textAlign = 'center'; c.textBaseline = 'middle';
                c.fillText(n ? String(n) : k.label, x0, y + 1);
            });
            c.restore();
        }
        function drawScoreText(c, text, x, y, height, align = 'right') {
            const rs = view.rankSkin;
            const glyph = (ch) => rs && rs[`score-${ch === '.' ? 'dot' : ch === '%' ? 'percent' : ch === ',' ? 'comma' : ch}`];
            const g0 = glyph('0');
            if (!g0) {
                c.save();
                c.font = `300 ${Math.round(height * 1.05)}px system-ui, sans-serif`;
                c.fillStyle = '#fff'; c.textAlign = align; c.textBaseline = 'top';
                c.shadowColor = 'rgba(0,0,0,0.6)'; c.shadowBlur = 4;
                c.fillText(text, x, y);
                const fw = c.measureText(text).width;
                c.restore();
                return fw;
            }
            const k = height / (g0.bmp.height * g0.s);
            const ov = (rs.scoreOverlap || 0) * k;
            const parts = [...text].map((ch) => glyph(ch)).filter(Boolean);
            // each glyph at the height its own file gives relative to the digits (as stable)
            const sizes = parts.map((g) => { const sp = spanOf(g.bmp); return { g, sp, gw: (sp.x1 - sp.x0) * g.s * k, gh: g.bmp.height * g.s * k }; }).filter((z) => z.gw > 0);
            const total = sizes.reduce((a, z) => a + z.gw - ov, ov);
            let dx = align === 'right' ? x - total : x;
            for (const z of sizes) {
                c.drawImage(z.g.bmp, z.sp.x0, 0, z.sp.x1 - z.sp.x0, z.g.bmp.height, dx, y, z.gw, z.gh);
                dx += z.gw - ov;
            }
            return total;
        }
        /* combo bursts (osu!'s option, off by default: the user's own game has them off): at each
           milestone (osu! wiki, Gameplay/Combo_milestone) the skin's comboburst slides in from a
           side, standing on the bottom edge, at 0.8 alpha, then fades out. Speed and fade as
           opsu! (a reimplementation of stable): 0.5 px a ms in a 768-tall screen, then 1.2 s.
           osu! and catch alternate sides; mania stands beside the stage (ComboBurstStyle).
           Each set restarts at the first image with each new run; ComboBurstRandom picks one.
           Only a skin's own images: without them nothing shows (the user chose this over osu!'s default). */
        /* the countdown (stable's, as countdownTiming above): "ready" in over a beat from 6 before
           "go", out from 4 before; 3, 2, 1 each in over 0.2 of a beat up to its count; "go" by
           its beat, out from 0.3 after. Skin 2.0+ (and the default): all centred, counts
           shrinking from 1.4 and leaving one by one. Skin 1.0 with its own count1: 3 and 2 either
           side of the middle, "ready" spinning in from 3x, all counts leaving together at "go".
           In stable's 1024 x 768 space, centred. Only the skin's own images and sounds: a skin
           without them shows and plays nothing (the user chose this over osu!'s defaults). */
        function drawCountdown(c, v, t) {
            if (session.cd === undefined) session.cd = countdownTiming(map, replay.mode);
            const cd = session.cd;
            if (!cd) return;
            const g = cd.go, b = cd.beat;
            if (t < g - 6 * b || t > g + b) return;
            const info = view.hudSkin && view.hudSkin.countdown;
            const own = info ? info.own : {};
            // only the skin's own images (the user's choice: no osu! default stands in)
            const pick = (n) => (own[n] && own[n] !== 'blank' ? own[n] : null);
            if (!info) return;
            const newLayout = info.version > 1 || !own.count1 || own.count1 === 'blank';
            const k = Math.min(v.w / 1024, v.h / 768);
            const cx = v.w / 2, cy = v.h / 2;
            const p = (t0, dur) => (dur <= 0 ? (t >= t0 ? 1 : 0) : Math.max(0, Math.min(1, (t - t0) / dur)));
            const outCubic = (x) => 1 - Math.pow(1 - x, 3);
            const draw = (img, alpha, scale, rot, origin = 'c', dx = 0) => {
                if (!img || alpha <= 0) return;
                const iw = img.bmp.width * img.s * k, ih = img.bmp.height * img.s * k;
                c.save();
                c.globalAlpha = Math.min(1, alpha);
                c.translate(cx + dx * k, cy);
                if (rot) c.rotate(rot);
                c.scale(scale, scale);
                const ox = origin === 'r' ? -iw : origin === 'l' ? 0 : -iw / 2;
                c.drawImage(img.bmp, ox, -ih / 2, iw, ih);
                c.restore();
            };
            // ready
            {
                const pin = p(g - 6 * b, b), pout = p(g - 4 * b, b);
                const alpha = pin * (1 - pout);
                let scale = newLayout ? 1 : 3 - 2 * pin;
                scale += ((newLayout ? 1.2 : 1.8) - 1) * pout;
                const rot = newLayout ? 0 : -0.4 * (1 - pin);
                if (t < g - 3 * b) draw(pick('ready'), alpha, scale, rot);
            }
            // 3, 2, 1
            const one = pick('count1');
            const side = !newLayout && one ? (one.bmp.width * one.s / 6.8) * 1.6 : 0;
            for (const n of [3, 2, 1]) {
                const inStart = g - (n + 0.2) * b, inEnd = g - n * b;
                if (t < inStart) continue;
                const outStart = newLayout ? g - (n - 1 + 0.2) * b : g - 0.2 * b;
                const outEnd = newLayout ? g - (n - 1) * b : g + 0.2 * b;
                const pin = p(inStart, inEnd - inStart), pout = p(outStart, outEnd - outStart);
                const scale = newLayout ? 1.4 - 0.4 * pin : 1;
                const img = pick(`count${n}`);
                if (!newLayout && n === 3) draw(img, pin * (1 - pout), scale, 0, 'r', -side);
                else if (!newLayout && n === 2) draw(img, pin * (1 - pout), scale, 0, 'l', side);
                else draw(img, pin * (1 - pout), scale, 0);
            }
            // go
            {
                const s0 = g - 0.6 * b, grow = 0.8 * b;
                let alpha, scale, rot = 0;
                if (newLayout) {
                    if (t < s0) return;
                    scale = 1.4 - 0.4 * p(s0, grow);
                    alpha = p(g - 0.2 * b, 0.2 * b);
                } else {
                    if (t < s0) return;
                    alpha = p(s0, 0.6 * b);
                    const q = outCubic(p(s0, grow));
                    rot = -4 * (1 - q);
                    scale = 0.2 + 0.8 * q;
                }
                alpha *= 1 - p(g + 0.3 * b, 0.7 * b);
                draw(pick('go'), alpha, scale, rot);
            }
        }

        /* stable's warning arrows (2015 client, as sundeiii/reprise-lazer's SectionPassFailOverlay):
           one near each corner, 128 across and 160 down from it in 768-tall space, the right
           ones flipped; on 100 ms, off 100 ms. Before each break ends: as many blinks as fit (up
           to 5) ending at its end, then up to 2 more while the next objects come in (as the
           approach time allows). Also before the first object when it is over 6 s in and the
           map has no countdown. Not in taiko or mania. Only the skin's own arrow. */
        function warnWindows() {
            if (session.warnWins) return session.warnWins;
            const wins = [];
            const pre = prep.preempt;
            if ((replay.mode === 0 || replay.mode === 2) && pre > 0) {
                const extra = Math.min(2, Math.floor(pre / 200));
                for (const b of map.breaks || []) {
                    if (b.end - b.start < 650) continue;
                    const count = Math.min(5, Math.floor((b.end - b.start + 200) / 200)) + extra;
                    wins.push({ start: b.end - 200 * (count - extra), count });
                }
                const first = map.objects.length ? map.objects[0].time : 0;
                if (first > 6000 && !countdownTiming(map, replay.mode)) wins.push({ start: first - pre - 900, count: 5 + extra });
            }
            session.warnWins = wins;
            return wins;
        }
        const tintedArrow = new Map();
        function drawWarnArrows(c, v, t, u) {
            const wa = view.hudSkin && view.hudSkin.warnArrow;
            if (!wa) return;
            const on = warnWindows().some((w) => t >= w.start && t < w.start + w.count * 200 && (t - w.start) % 200 < 100);
            if (!on) return;
            // play-warningarrow is multiplied by red on skin 2.0+
            let src = wa.img.bmp;
            if (wa.red) {
                src = tintedArrow.get(wa.img.bmp);
                if (!src) {
                    src = document.createElement('canvas');
                    src.width = wa.img.bmp.width; src.height = wa.img.bmp.height;
                    const g = src.getContext('2d');
                    g.drawImage(wa.img.bmp, 0, 0);
                    g.globalCompositeOperation = 'multiply'; g.fillStyle = '#f00'; g.fillRect(0, 0, src.width, src.height);
                    g.globalCompositeOperation = 'destination-in'; g.drawImage(wa.img.bmp, 0, 0);
                    tintedArrow.set(wa.img.bmp, src);
                }
            }
            const iw = wa.img.bmp.width * wa.img.s * u, ih = wa.img.bmp.height * wa.img.s * u;
            const ix = 128 * u, iy = 160 * u;
            for (const [x, y, flip] of [[ix, iy, false], [ix, v.h - iy, false], [v.w - ix, iy, true], [v.w - ix, v.h - iy, true]]) {
                c.save();
                c.translate(x, y);
                if (flip) c.scale(-1, 1);
                c.drawImage(src, -iw / 2, -ih / 2, iw, ih);
                c.restore();
            }
        }

        function drawBurst(c, v, t, st, u, who = hudA) {
            if (!prefs.comboBurst || replay.mode === 1 || !window.replaySounds) return;
            const RS = window.replaySounds;
            if (!who.burstList) who.burstList = RS.comboReaching(replay.mode, who.prep, (n) => RS.isMilestone(replay.mode, n));
            const list = who.burstList;
            let lo = 0, hi = list.length - 1, k = -1;
            while (lo <= hi) { const mid = (lo + hi) >> 1; if (list[mid].t <= t) { k = mid; lo = mid + 1; } else hi = mid - 1; }
            if (k < 0 || t - list[k].t > 4000) return;
            const hs = view.hudSkin;
            const b = hs && hs.bursts;
            let set = b ? (replay.mode === 3 ? b.mania : replay.mode === 2 ? b.fruits : b.std) : null;
            // only the skin's own: a skin without combo bursts shows none (the user's choice, not
            // stable's default pippi)
            if (!set || !set.length) return;
            const first = replay.mode === 3 ? 100 : 30;
            let run = k;
            while (run > 0 && list[run].combo !== first) run--;
            const j = k - run;
            const rnd = (x) => { const r = Math.sin((x + 1) * 12.9898) * 43758.5453; return r - Math.floor(r); };
            const img = set[hs && hs.burstRandom ? Math.floor(rnd(k) * set.length) : j % set.length];
            const iw = img.bmp.width * img.s * u, ih = img.bmp.height * img.s * u;
            const dt = t - list[k].t;
            const slide = (img.bmp.width * img.s) / 0.5; // ms to come all the way in
            const a = dt < slide ? 0.8 : 0.8 * (1 - (dt - slide) / 1200);
            if (a <= 0) return;
            const q = Math.min(1, dt / slide);
            let x;
            if (replay.mode === 3 && st && st.stage) {
                const style = hs && hs.maniaBurstStyle ? hs.maniaBurstStyle(prep.keys) : 'right';
                const right = style === 'right' || (style === 'both' && rnd(k + 7) < 0.5);
                x = right ? st.stage.x + st.stage.w + iw * (1 - q) : st.stage.x - iw - iw * (1 - q);
            } else {
                x = j % 2 === 0 ? v.w - iw * q : -iw + iw * q;
            }
            c.save();
            c.globalAlpha = a;
            c.drawImage(img.bmp, x, v.h - ih, iw, ih);
            c.restore();
        }

        // what the skin shows on the play itself, in the game view and under a custom layout too:
        // the countdown, the break's warning arrows, combo bursts, section pass / fail
        function drawPlayEvents(c, v, t, st, who = hudA) {
            const u = Math.min(v.h, v.w * 0.9) / 768;
            drawCountdown(c, v, t);
            drawWarnArrows(c, v, t, u);
            drawBurst(c, v, t, st, u, who);
            drawSection(c, v, t, u, who.sections);
        }
        function drawGameHud(c, v, t, st, who = hudA) {
            const { w } = v;
            // sized by the screen's height, as in the game; on a phone held upright by its width
            const h = Math.min(v.h, w * 0.9);
            const hs = view.hudSkin;
            const u = h / 768; // a skin's 1x pixel on this screen, as stable scales its HUD
            c.save();
            drawPlayEvents(c, v, t, st, who);
            // the health bar
            // (a skin may have only the fill: the bar then floats on the play)
            if (hs && (hs['scorebar-colour'] || hs['scorebar-bg'])) {
                c.save();
                // mania: standing up at the stage's right edge, filling upwards (as stable)
                // (osu! wiki, Skinning/Interface: turned a quarter anticlockwise, 0.7×, at the stage's bottom right)
                if (replay.mode === 3 && st.stage) { c.translate(st.stage.x + st.stage.w + 1.3 * u, v.h); c.rotate(-Math.PI / 2); c.scale(0.7, 0.7); }
                const bgI = hs['scorebar-bg'], fill = hs['scorebar-colour'];
                if (bgI) c.drawImage(bgI.bmp, 0, 0, bgI.bmp.width * bgI.s * u, bgI.bmp.height * bgI.s * u);
                const newStyle = !!hs['scorebar-marker'];
                // the fill at (12, 12) with a marker, (5, 16) without (osu! wiki)
                const fx = (newStyle ? 12 : 5) * u, fy = (newStyle ? 12 : 16) * u;
                const hp = Math.max(0, Math.min(1, who.hp(t)));
                // (a skin can hide just the fill with a blank file: the frame and marker stay)
                const fw = fill ? fill.bmp.width * fill.s * u : 0, fh = fill ? fill.bmp.height * fill.s * u : 0;
                if (fill && hp > 0) c.drawImage(fill.bmp, 0, 0, fill.bmp.width * hp, fill.bmp.height, fx, fy, fw * hp, fh);
                const mk = newStyle ? hs['scorebar-marker'] : (hp < 0.2 && hs['scorebar-kidanger2']) || (hp < 0.5 && hs['scorebar-kidanger']) || hs['scorebar-ki'];
                if (mk) {
                    const mw = mk.bmp.width * mk.s * u, mh = mk.bmp.height * mk.s * u;
                    // centred at y 16, at the end of the fill; the marker is drawn additive
                    if (newStyle) c.globalCompositeOperation = 'lighter';
                    c.drawImage(mk.bmp, fx + fw * hp - mw / 2, 16 * u - mh / 2, mw, mh);
                    c.globalCompositeOperation = 'source-over';
                }
                c.restore();
            }
            // the score, top right, and the accuracy under it with the time pie at its left
            // (on the page, clear of the player's ✕ in the corner)
            /* sizes as stable (osu!lazer's LegacyScoreCounter / LegacyAccuracyCounter / LegacySongProgress, which
               rewrite it; u = height/768): the skin's score digits at their own size × 0.96, the accuracy × 0.6 × 0.96
               under it, the time pie 33 across, 18 to the accuracy's left (owner 2026-12-23: same size as in game).
               A skin without score digits keeps the text sizes used before. */
            const u768 = h / 768, g0 = view.rankSkin && view.rankSkin['score-0'];
            const digitH = g0 ? g0.bmp.height * g0.s : 0;
            const right = w - (g0 ? 10 * u768 : h * 0.012) - (v.hudInset || 0);
            const scoreH = g0 ? digitH * 0.96 * u768 : h * 0.062, accH = g0 ? digitH * 0.576 * u768 : h * 0.036;
            /* the score chases each new value as stable's does (measured frame by frame from the owner's stable
               recording 2026-12-14): every 1/60 s it covers about a quarter of what is left (also in the cuttingedge recording: settles in ~0.4 s), so it settles within
               ~0.2 s; it jumps straight back on a seek */
            const sc = who.score(t), nowR = hudClock();
            const ra = who.roll || (who.roll = { shown: sc, at: nowR });
            if (sc < ra.shown || nowR < ra.at) ra.shown = sc;
            else ra.shown += (sc - ra.shown) * (1 - Math.exp(-Math.min(1000, nowR - ra.at) / 60));
            if (sc - ra.shown < 0.5) ra.shown = sc;
            ra.at = nowR;
            const shownScore = Math.round(ra.shown);
            drawScoreText(c, String(shownScore).padStart(8, '0'), right, g0 ? 0 : h * 0.006, scoreH);
            const accY = g0 ? scoreH + 9 * u768 : h * 0.006 + scoreH + h * 0.008;
            const accRight = g0 ? right - 7 * u768 : right;
            const accText = `${(st.acc * 100).toFixed(2)}%`;
            const accW = drawScoreText(c, accText, accRight, accY, accH);
            {
                const f = Math.max(0, Math.min(1, (t - pieFrom) / (pieTo - pieFrom)));
                const r = g0 ? 16.5 * u768 : accH * 0.42;
                const cx = accRight - accW - r - (g0 ? 18 * u768 : h * 0.016), cy = accY + accH / 2;
                c.fillStyle = 'rgba(0,0,0,0.35)';
                c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.fill();
                if (f > 0) {
                    c.fillStyle = 'rgba(255,255,255,0.75)';
                    c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + f * Math.PI * 2); c.closePath(); c.fill();
                }
                c.strokeStyle = 'rgba(255,255,255,0.9)'; c.lineWidth = Math.max(1, r * 0.12);
                c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.stroke();
            }
            /* the play's pp so far under the accuracy (owner 2026-12-14; stable has none): as the results screen
               shows it (gold #ffd166, heavy, a smaller "pp" after it); the mod icons move down */
            let ppRow = 0;
            const ppNow = who.pp ? who.pp(t) : null;
            if (ppNow != null) {
                const ppH = h * 0.05, base = accY + accH + h * 0.006 + ppH;
                c.save();
                c.fillStyle = '#ffd166'; c.textAlign = 'right'; c.textBaseline = 'alphabetic';
                c.shadowColor = 'rgba(0,0,0,0.8)'; c.shadowBlur = 8;
                c.font = `700 ${Math.round(ppH * 0.48)}px system-ui, sans-serif`;
                const lw = c.measureText(' pp').width;
                c.fillText(' pp', right, base);
                c.font = `800 ${Math.round(ppH)}px system-ui, sans-serif`;
                c.fillText(Math.round(ppNow).toLocaleString(), right - lw, base);
                c.restore();
                ppRow = ppH + h * 0.006;
            }
            if (replay.mode === 1 || replay.mode === 2) drawKeyOverlay(c, w, h, t);
            // (stable's scrolling "REPLAY MODE - Watching ..." line is left out: the user asked for it gone)
            const tickY = h * 0.138 + ppRow;
            // the mod icons, right to left under the line: the visitor's skin's selection-mod-*
            // at the skin's own size, as stable draws them (its 768-high screen; measured from the
            // user's stable footage: a 1x 66-px icon is 66 there). A blank file hides that icon.
            // Without one: osu!stable's default icon (osu! wiki, CC BY-NC 4.0), else the site's badge
            if (who.mods.length) {
                const u768 = h / 768;
                const boxH = 66 * u768, top = tickY + h * 0.02;
                let mx = right;
                for (let i = who.mods.length - 1; i >= 0; i--) {
                    const m = who.mods[i];
                    const file = window.replaySkin.HUD_MOD_FILE[m];
                    const own = hs && hs.mods && file && hs.mods[file];
                    if (own && own.blank) continue;
                    if (own) {
                        const iw = own.bmp.width * own.s * u768, ih = own.bmp.height * own.s * u768;
                        c.drawImage(own.bmp, mx - iw, top, iw, ih);
                        mx -= iw * 0.62;
                    } else {
                        const im = modFallback(m);
                        if (im && im.complete && im.naturalWidth) {
                            // stable's default icon at its own (1x) size; the badge in the same box
                            const iw = im.dataset.badge ? 68 * u768 : (im.naturalWidth / 3) * u768;
                            const ih = im.dataset.badge ? Math.min(boxH, (im.naturalHeight / im.naturalWidth) * iw) : (im.naturalHeight / 3) * u768;
                            c.drawImage(im, mx - iw, top + (im.dataset.badge ? (boxH - ih) / 2 : 0), iw, ih);
                            mx -= iw * 0.62;
                        }
                    }
                }
            }
            c.restore();
        }

        /* The opening of a video: the map's background, our logo beating at the
           map's BPM, and the map / player under it; it fades into the play. */
        const introIcon = new Image();
        introIcon.src = `assets/replay-intro/${['osu', 'taiko', 'fruits', 'mania'][replay.mode] || 'osu'}.png`;
        function drawIntro(c, v, sec, total) {
            const { w, h } = v;
            const a = Math.min(1, sec / 0.4) * Math.min(1, Math.max(0, (total - sec) / 0.6));
            if (a <= 0) return;
            c.save();
            c.globalAlpha = a;
            c.fillStyle = '#05040a'; c.fillRect(0, 0, w, h);
            if (bg) {
                const zoom = 1.04 + 0.03 * (sec / total);
                const s = Math.max(w / bg.width, h / bg.height) * zoom;
                c.globalAlpha = a * 0.22;
                c.drawImage(bg, (w - bg.width * s) / 2, (h - bg.height * s) / 2, bg.width * s, bg.height * s);
                c.globalAlpha = a;
            }
            // the logo: the site's icon (gradient disc, ring, dot), pulsing on the beat
            const bpm = Number(bm.bpm) * (prep.rate || 1) || 120;
            const beat = (sec * bpm / 60) % 1;
            const pulse = 1 + 0.045 * Math.exp(-beat * 6);
            const cx = w / 2, cy = h * 0.4, r = h * 0.17 * pulse;
            c.save();
            c.shadowColor = 'rgba(0,0,0,0.5)'; c.shadowBlur = h * 0.03;
            const g = c.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
            g.addColorStop(0, '#a855f7'); g.addColorStop(1, '#f472b6');
            c.fillStyle = g; c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.fill();
            c.restore();
            if (introIcon.complete && introIcon.naturalWidth) {
                // the mode's icon (assets/replay-intro/, the site owner's own; it has its own ring)
                const s2 = r * 1.72;
                c.drawImage(introIcon, cx - s2 / 2, cy - s2 / 2, s2, s2);
            } else {
                c.fillStyle = '#fff'; c.strokeStyle = '#fff'; c.lineWidth = r * 0.1;
                c.beginPath(); c.arc(cx, cy, r * 0.7, 0, Math.PI * 2); c.stroke();
                c.beginPath(); c.arc(cx, cy, r * 0.36, 0, Math.PI * 2); c.fill();
            }
            // the words
            c.textAlign = 'center'; c.textBaseline = 'top';
            c.shadowColor = 'rgba(0,0,0,0.8)'; c.shadowBlur = 6;
            let y = cy + h * 0.17 * 1.05 + h * 0.03;
            c.font = `800 ${Math.round(h * 0.024)}px system-ui, sans-serif`; c.fillStyle = 'rgba(255,255,255,0.7)';
            c.fillText('Hanabi', cx, y); y += h * 0.05;
            const fit = (text, max) => { let s2 = text; while (s2.length > 4 && c.measureText(s2).width > max) s2 = s2.slice(0, -2); return s2 === text ? text : s2 + '…'; };
            c.font = `800 ${Math.round(h * 0.046)}px system-ui, sans-serif`; c.fillStyle = '#fff';
            c.fillText(fit(`${map.metadata.Artist || bm.artist} - ${map.metadata.Title || bm.title}`, w * 0.86), cx, y); y += h * 0.06;
            c.font = `700 ${Math.round(h * 0.032)}px system-ui, sans-serif`; c.fillStyle = srColor || '#f472b6';
            c.fillText(fit(`[${map.metadata.Version || bm.version}]  ${sr.toFixed(2)}★`, w * 0.86), cx, y); y += h * 0.05;
            c.font = `600 ${Math.round(h * 0.028)}px system-ui, sans-serif`; c.fillStyle = 'rgba(255,255,255,0.85)';
            c.fillText(`mapped by ${map.metadata.Creator || bm.creator}`, cx, y); y += h * 0.042;
            const modTxt = modsLabel(replay.mods);
            // "played by NAME [flag]  +MODS", centred as one line
            const who = session.cmp ? `${replay.player}  vs  ${session.cmp.replay.player}` : `played by ${replay.player}`;
            const modPart = modTxt && modTxt !== 'NM' ? `  +${modTxt.replace(/^\+/, '')}` : '';
            const hasFlag = introFlag.complete && introFlag.naturalWidth > 0;
            const fs2 = h * 0.028, fw = hasFlag ? fs2 * 1.3 : 0, gap = hasFlag ? fs2 * 0.35 : 0;
            const wWho = c.measureText(who).width, wMod = c.measureText(modPart).width;
            let lx = cx - (wWho + gap + fw + wMod) / 2;
            c.textAlign = 'left';
            c.fillText(who, lx, y); lx += wWho + gap;
            if (hasFlag) { c.shadowBlur = 0; c.drawImage(introFlag, lx, y + fs2 * 0.55 - fw / 2, fw, fw); c.shadowBlur = 6; lx += fw; }
            c.fillText(modPart, lx, y);
            c.restore();
        }

        /* Two players in a video: taiko as two full-width lanes one above the other,
           standard, mania and catch side by side (each player's own field, cursor and
           judgements); the score bar along the bottom. */
        const CMP_A = '#f472b6', CMP_B = '#5fb4ff';
        const cmpFlagB = new Image();
        cmpFlagB.crossOrigin = 'anonymous';
        function twemojiFlag(code) {
            if (!/^[A-Za-z]{2}$/.test(code || '')) return '';
            const cps = [...String(code).toUpperCase()].map((ch) => (0x1f1e6 + ch.charCodeAt(0) - 65).toString(16)).join('-');
            return `https://cdn.jsdelivr.net/gh/jdecked/twemoji@15.1.0/assets/72x72/${cps}.png`;
        }
        function cmpLabel(c, x, y, align, col, name, flag, st2, ppV, size, modBits) {
            c.save();
            c.textBaseline = 'top'; c.shadowColor = 'rgba(0,0,0,0.85)'; c.shadowBlur = 4;
            c.font = `italic 800 ${Math.round(size)}px system-ui, sans-serif`;
            const nw = c.measureText(name).width;
            const fw = flag && flag.complete && flag.naturalWidth ? size * 1.1 : 0;
            const x0 = align === 'left' ? x : x - nw - (fw ? fw + size * 0.3 : 0);
            c.fillStyle = col; c.textAlign = 'left';
            c.fillText(name, x0, y);
            if (fw) { c.shadowBlur = 0; c.drawImage(flag, x0 + nw + size * 0.3, y - size * 0.02, fw, fw); c.shadowBlur = 4; }
            const counts = st2.counts || {};
            const ml = modsLabel(modBits || 0);
            const line = `${ml && ml !== 'NM' ? `+${ml} · ` : ''}${((st2.acc ?? 1) * 100).toFixed(2)}%${ppV != null ? ` · ${Math.round(ppV)}pp` : ''} · ${(st2.combo || 0).toLocaleString()}x · ${counts.MISS || 0} miss`;
            c.font = `700 ${Math.round(size * 0.62)}px system-ui, sans-serif`; c.fillStyle = 'rgba(255,255,255,0.92)';
            c.textAlign = align;
            c.fillText(line, x, y + size * 1.12);
            c.restore();
        }
        function cmpScoreBar(c, w, h, top, sA, sB) {
            const bh = h - top;
            c.save();
            c.fillStyle = 'rgba(8,6,14,0.92)'; c.fillRect(0, top, w, bh);
            const m = w * 0.04, ty = top + bh * 0.2, th = Math.max(6, bh * 0.14);
            c.fillStyle = 'rgba(255,255,255,0.12)'; c.fillRect(m, ty, w - m * 2, th);
            const d = sA - sB, span = Math.max(50000, Math.max(sA, sB) * 0.15);
            const frac = Math.min(1, Math.abs(d) / span) * 0.5 * (w - m * 2);
            c.fillStyle = d >= 0 ? CMP_A : CMP_B;
            if (d >= 0) c.fillRect(w / 2 - frac, ty, frac, th); else c.fillRect(w / 2, ty, frac, th);
            c.fillStyle = '#fff'; c.fillRect(w / 2 - 1, ty - 3, 2, th + 6);
            c.textBaseline = 'top';
            const fs = Math.round(bh * 0.36), sy = ty + th + bh * 0.1;
            c.font = `800 ${fs}px system-ui, sans-serif`;
            c.textAlign = 'left'; c.fillStyle = d >= 0 ? CMP_A : 'rgba(255,255,255,0.75)'; c.fillText(sA.toLocaleString(), m, sy);
            c.textAlign = 'right'; c.fillStyle = d < 0 ? CMP_B : 'rgba(255,255,255,0.75)'; c.fillText(sB.toLocaleString(), w - m, sy);
            if (d) {
                c.textAlign = 'center'; c.font = `700 ${Math.round(fs * 0.62)}px system-ui, sans-serif`;
                c.fillStyle = d > 0 ? CMP_A : CMP_B; c.fillText(`+${Math.abs(d).toLocaleString()}`, w / 2, sy + fs * 0.2);
            }
            c.restore();
        }
        function drawCompareVideo(c, v, t) {
            const cmp = session.cmp;
            const { w, h } = v;
            const barTop = Math.round(h * 0.875);
            const sA = cmp.scoreA(t), sB = cmp.scoreB(t);
            const pA = ppAt(t), pB = cmp.ppAt(t);
            let stA, stB;
            c.fillStyle = '#05040a'; c.fillRect(0, 0, w, h);
            const lab = h * 0.034;
            if (replay.mode === 1) {
                // two full-width lanes, one above the other (taiko.js puts its lane at
                // 0.3 h – 0.525 h of the view it is given)
                const hv = h * 0.85, band = hv * 0.225;
                const ys = [h * 0.15, h * 0.15 + band + h * 0.12];
                [[prep, 0, CMP_A], [cmp.prep, 1, CMP_B]].forEach(([pp2, i, col]) => {
                    c.save();
                    c.beginPath(); c.rect(0, ys[i], w, band); c.clip();
                    c.translate(0, ys[i] - hv * 0.3);
                    const s2 = M.draw(c, { ...v, h: hv, deferMeter: false }, pp2, t);
                    c.restore();
                    if (i) stB = s2; else stA = s2;
                    c.fillStyle = col; c.fillRect(0, ys[i] - 3, w, 3);
                });
                cmpLabel(c, 14, ys[0] - lab * 2.05, 'left', CMP_A, replay.player, introFlag, stA, pA, lab, replay.mods);
                cmpLabel(c, 14, ys[1] - lab * 2.05, 'left', CMP_B, cmp.replay.player, cmpFlagB, stB, pB, lab, cmp.replay.mods);
            } else {
                // standard, mania and catch: two halves side by side
                const half = w / 2;
                [[prep, 0, CMP_A], [cmp.prep, 1, CMP_B]].forEach(([pp2, i, col]) => {
                    c.save();
                    c.beginPath(); c.rect(i * half, 0, half, barTop); c.clip();
                    c.translate(i * half, 0);
                    const s2 = M.draw(c, { ...v, deferMeter: false, w: half, h: barTop, maxField: half * 0.8, fieldW: 0.76 }, pp2, t);
                    c.restore();
                    if (i) stB = s2; else stA = s2;
                });
                c.fillStyle = 'rgba(255,255,255,0.5)'; c.fillRect(half - 1, 0, 2, barTop);
                cmpLabel(c, 14, 10, 'left', CMP_A, replay.player, introFlag, stA, pA, lab * 0.9, replay.mods);
                cmpLabel(c, half + 14, 10, 'left', CMP_B, cmp.replay.player, cmpFlagB, stB, pB, lab * 0.9, cmp.replay.mods);
            }
            cmpScoreBar(c, w, h, barTop, sA, sB);
        }

        const pauseEl = $('rp-pause');
        const showPause = (on) => { pauseEl.hidden = !on; };
        stage.addEventListener('click', () => {
            if (!pauseEl.hidden) { showPause(false); if (!clock.running()) clock.toggle(); return; }
            if (clock.running()) { clock.toggle(); showPause(true); }
            else clock.toggle();
        });
        pauseEl.addEventListener('click', (e) => {
            const b = e.target.closest('[data-act]');
            if (!b) { showPause(false); if (!clock.running()) clock.toggle(); return; }
            showPause(false);
            if (b.dataset.act === 'resume') { if (!clock.running()) clock.toggle(); }
            else if (b.dataset.act === 'restart') clock.restart();
            else if (b.dataset.act === 'change') openReplayViewer();
        });
        audio.addEventListener('play', () => showPause(false));
        const startEl = $('rp-start');
        startEl.addEventListener('click', (e) => {
            const v = e.target.closest('[data-v]');
            if (v) { const b = $('rp-hud-mode').querySelector(`[data-v="${v.dataset.v}"]`); if (b) b.click(); return; }
            const lk = e.target.closest('[data-look]');
            if (lk) {
                for (const x of startEl.querySelectorAll('[data-look]')) x.setAttribute('aria-pressed', String(x === lk));
                let tries = 0; const go = () => { if (window.replayHud && window.replayHud.look(lk.dataset.look)) return; if (++tries < 30) setTimeout(go, 200); }; go();
                return;
            }
            if (e.target.closest('.rp-start-card') && !e.target.closest('#rp-start-play')) return;
            startEl.hidden = true;
            if (!clock.running()) clock.toggle();
        });

        // the control bar slides out when the pointer comes near the bottom (devices with a mouse)
        const body = $('rp-body');
        let barTimer = 0;
        const showBar = (on) => { body.classList.toggle('rp-bar-shown', on); };
        body.addEventListener('mousemove', (e) => {
            const rect = body.getBoundingClientRect();
            const near = e.clientY > rect.bottom - 150;
            if (near) { showBar(true); clearTimeout(barTimer); }
            else if (body.classList.contains('rp-bar-shown') && !body.querySelector('.rp-menu[open]')) {
                clearTimeout(barTimer);
                barTimer = setTimeout(() => { if (!body.querySelector('.rp-menu[open]')) showBar(false); }, 150);
            }
        });
        body.addEventListener('mouseleave', () => { clearTimeout(barTimer); barTimer = setTimeout(() => { if (!body.querySelector('.rp-menu[open]')) showBar(false); }, 150); });

        /* ===== 🔗 分享: a link with a preview (worker/replay-share.js) ===== */
        $('rp-share-btn').addEventListener('click', () => openShare());
        /* The link's picture, 1280x720 (owner picked layout B, 2026-12-25; before: the whole screen, whose own score and
           leaderboard ran into the grade): the map's background as a poster, the play alone in a window, and the result
           in a band large enough to read in Discord's small embed. No play button: Discord draws its own on a video. */
        async function shareCard() {
            const W = 1280, H = 720;
            const c = document.createElement('canvas');
            c.width = W; c.height = H;
            const g = c.getContext('2d');
            const FONT = '"Space Grotesk", "Noto Sans TC", "Microsoft JhengHei", system-ui, sans-serif';
            await document.fonts.load(`700 40px ${FONT}`).catch(() => {});
            // (a picture that doesn't come in 4 s is left out)
            const load = (src) => Promise.race([new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; }), new Promise((r) => setTimeout(() => r(null), 4000))]);
            await Promise.race([profileP, new Promise((r) => setTimeout(r, 3000))]);
            const uid = (/a\.ppy\.sh\/(\d+)/.exec(($('rp-avatar') || {}).src || '') || [])[1];
            const lzMods = replay.lazer && replay.lazer.mods ? replay.lazer.mods.map((x) => x.acronym) : [];
            const mods = [...new Set([...(typeof replayModList === 'function' ? replayModList(replay.mods).filter((x) => x !== 'NM') : []), ...lzMods])]
                .filter((m, i, l) => !(m === 'DT' && l.includes('NC')) && !(m === 'SD' && l.includes('PF')));
            const [rankImg, ava, modeIcon, ...modImgs] = await Promise.all([
                rankImage ? load(`assets/osu-resources/skin-legacy/ranking-${rankImage}@2x.png`) : null,
                uid ? load(`/.netlify/functions/osu-avatar?id=${uid}`) : null,
                load(`assets/icons/mode-${['standard', 'taiko', 'catch', 'mania'][replay.mode]}.svg`),
                ...mods.map((m) => load(`assets/discord-emoji/m_${encodeURIComponent(m.toLowerCase())}.png`)),
            ]);
            const rr = (x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
            const cover = (im, x, y, w, h, r) => {
                g.save(); rr(x, y, w, h, r); g.clip();
                if (im) { const k = Math.max(w / im.width, h / im.height); g.drawImage(im, x + (w - im.width * k) / 2, y + (h - im.height * k) / 2, im.width * k, im.height * k); }
                g.restore();
            };
            // smaller until it fits, then cut with …; returns the width drawn
            const text = (str, x, y, max, size, weight, colour, right) => {
                let px = size, out = String(str || '');
                const least = Math.max(26, size * 0.55);
                g.font = `${weight} ${px}px ${FONT}`;
                while (g.measureText(out).width > max && px > least) { px -= 2; g.font = `${weight} ${px}px ${FONT}`; }
                if (g.measureText(out).width > max) { const l = [...out]; while (l.length > 1 && g.measureText(`${l.join('').trimEnd()}…`).width > max) l.pop(); out = `${l.join('').trimEnd()}…`; }
                g.textAlign = right ? 'right' : 'left'; g.textBaseline = 'alphabetic'; g.fillStyle = colour; g.fillText(out, x, y); g.textAlign = 'left';
                return g.measureText(out).width;
            };
            // a busy moment of play, not whatever time the player is at (owner 2026-12-18: at 0:00 no notes show): of 24
            // random objects between 15% and 85% of the map, the one with the most others within a second. Drawn on a
            // canvas of its own with no HUD, so the player on screen doesn't move; a few frames before it for the trails
            const pw = 550, ph = 400, shot = document.createElement('canvas');
            shot.width = pw * 2; shot.height = ph * 2;
            const objs = (map.objects || []).map((o) => o.time).filter((x) => Number.isFinite(x));
            let at = objs[0] || 0, best = -1;
            const lo = Math.floor(objs.length * 0.15), hi = Math.max(lo + 1, Math.floor(objs.length * 0.85));
            for (let i = 0; i < 24 && objs.length > 4; i++) {
                const tt = objs[lo + Math.floor(Math.random() * (hi - lo))];
                const near = objs.filter((x) => Math.abs(x - tt) <= 1000).length;
                if (near > best) { best = near; at = tt; }
            }
            const realCtx = ctx, realView = view, realClock = hudClock;
            let played = true;
            try {
                const c2 = shot.getContext('2d');
                const v = { ...view, hud: 'custom', bg, w: shot.width, h: shot.height, dpr: 1, hudInset: 0, deferMeter: true, bgDim: Math.min(0.75, Number.isFinite(Number(view.bgDim)) ? Number(view.bgDim) : 0.75) };
                ctx = c2; view = v;
                for (let i = 20; i >= 0; i--) {
                    const tt = at - i * 16 * (prep.rate || 1);
                    hudClock = () => tt;
                    c2.setTransform(1, 0, 0, 1, 0, 0);
                    M.draw(c2, v, prep, tt);
                    v.meterQueued = null;
                }
            } catch (err) { console.warn('[replay] share frame', err); played = false; } finally { ctx = realCtx; view = realView; hudClock = realClock; }

            // the poster, darker to the left where the words are
            g.fillStyle = '#1a1222'; g.fillRect(0, 0, W, H);
            if (bg) cover(bg, 0, 0, W, H, 0);
            const shade = g.createLinearGradient(0, 0, W, 0);
            shade.addColorStop(0, 'rgba(14,9,20,.94)'); shade.addColorStop(0.5, 'rgba(14,9,20,.74)'); shade.addColorStop(1, 'rgba(14,9,20,.3)');
            g.fillStyle = shade; g.fillRect(0, 0, W, H);
            // the play
            const px0 = 690, py0 = 56;
            if (played) {
                g.save(); g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 40; rr(px0, py0, pw, ph, 26); g.fillStyle = '#0b0910'; g.fill(); g.restore();
                cover(shot, px0, py0, pw, ph, 26);
                rr(px0, py0, pw, ph, 26); g.lineWidth = 4; g.strokeStyle = '#f472b6'; g.stroke();
            }
            // stars, mode, mods
            const wide = played ? 600 : W - 96;
            g.font = `700 32px ${FONT}`; g.textBaseline = 'middle'; g.textAlign = 'left';
            const st = `★ ${sr.toFixed(2)}`, sw = g.measureText(st).width + 44;
            rr(48, 48, sw, 58, 29); g.fillStyle = typeof starRawColor === 'function' ? starRawColor(sr) : srColor; g.fill();
            g.fillStyle = sr >= 6.5 ? '#ffd966' : 'rgba(0,0,0,.8)'; g.fillText(st, 70, 79);
            let mx = 48 + sw + 16;
            if (modeIcon) { g.save(); g.filter = 'invert(1)'; g.drawImage(modeIcon, mx, 49, 56, 56); g.restore(); mx += 70; }
            const ms = Math.min(68, (48 + wide - mx) / Math.max(1, mods.length) - 8);
            mods.forEach((m, i) => {
                if (modImgs[i]) g.drawImage(modImgs[i], mx, 77 - ms / 2, ms, ms);
                else { rr(mx, 77 - ms * 0.32, ms, ms * 0.64, 10); g.fillStyle = '#f472b6'; g.fill(); g.fillStyle = '#fff'; g.font = `700 ${Math.round(ms * 0.4)}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(m, mx + ms / 2, 78); g.textAlign = 'left'; }
                mx += ms + 8;
            });
            // the map and the player
            const md = map.metadata || {};
            text(md.Title || bm.title, 48, 204, wide, 76, 700, '#fff');
            text(md.Artist || bm.artist, 48, 256, wide, 36, 500, 'rgba(255,255,255,.8)');
            text(`[${md.Version || bm.version || ''}]`, 48, 304, wide, 36, 500, 'rgba(255,255,255,.8)');
            if (ava) cover(ava, 48, 344, 96, 96, 24);
            text(replay.player, ava ? 166 : 48, 412, wide - (ava ? 118 : 0), 56, 700, '#f9a8d4');
            // the result
            rr(32, 492, W - 64, 196, 28); g.fillStyle = 'rgba(14,9,20,.86)'; g.fill();
            let x0 = 64;
            if (rankImg) { const k = Math.min(168 / rankImg.height, 190 / rankImg.width); g.drawImage(rankImg, 54, 590 - (rankImg.height * k) / 2, rankImg.width * k, rankImg.height * k); x0 = 54 + rankImg.width * k + 26; }
            const pp = ppAt(prep.lastTime + 1), combo = replay.maxCombo ? `${replay.maxCombo}x` : '';
            const right = Math.max(pp ? text(`${Math.round(pp).toLocaleString('en-US')}pp`, W - 64, 586, 380, 78, 700, '#ffd166', true) : 0,
                text(combo, W - 64, pp ? 656 : 620, 300, pp ? 46 : 78, 700, 'rgba(255,255,255,.88)', true));
            text(`${(accOf(record) * 100).toFixed(2)}%`, x0, 596, W - 104 - right - x0, 104, 700, '#fff');
            // each judgement in its colour, one size for the row
            const colours = M.colors ? M.colors() : {};
            const short = { MISS: '✕', ...(replay.mode === 2 ? { FRUIT: '300', DROP: '100', TINY: '50', TINYMISS: '50✕' } : replay.mode === 1 ? { 300: '300', 100: '100' } : {}) }; // the same in every language
            const cells = JUDGES.map((j) => [short[j] || String(j), String(record[j] || 0), colours[j] || '#f9a8d4']);
            let cs = 38, gap = 30;
            const rowW = () => { g.font = `700 ${cs}px ${FONT}`; return cells.reduce((n, [k, v]) => n + g.measureText(k).width + cs * 0.24 + g.measureText(v).width + gap, -gap); };
            while (rowW() > (W - 104 - right - x0) && cs > 22) { cs -= 1; gap = cs * 0.75; }
            let cx = x0;
            g.textBaseline = 'alphabetic'; g.textAlign = 'left';
            for (const [k, v, col] of cells) {
                g.fillStyle = col; g.fillText(k, cx, 658); cx += g.measureText(k).width + cs * 0.24;
                g.fillStyle = '#fff'; g.fillText(v, cx, 658); cx += g.measureText(v).width + gap;
            }
            return new Promise((done) => c.toBlob(done, 'image/jpeg', 0.88));
        }
        async function openShare() {
            if (!currentOsr) return;
            if (window.replayPause) window.replayPause();
            const old = root.querySelector('.rp-share');
            if (old) old.remove();
            const nowMs = session && session.clock ? session.clock.now() : 0;
            const at = Math.max(0, Math.floor(nowMs / 1000));
            const mmss = `${Math.floor(at / 60)}:${String(at % 60).padStart(2, '0')}`;
            const thumb = await shareCard().catch((err) => { console.warn('[replay] share picture', err); return null; });
            const meta = window.replayCurrentMeta ? window.replayCurrentMeta() : {};
            const counts = JUDGES.map((j) => `${jl(j)} ${record[j] || 0}`).join(' / ');
            const title = `${meta.stars ? `[${Number(meta.stars).toFixed(2)} ⭐] ` : ''}${meta.player || ''} | ${meta.artist ? `${meta.artist} - ` : ''}${meta.title || ''} [${meta.version || ''}]${meta.mods ? ` +${meta.mods}` : ''} ${((meta.acc || 0) * 100).toFixed(2)}%`;
            const thumbUrl = thumb ? URL.createObjectURL(thumb) : '';
            // a video needs the browser's encoder (Chrome, Edge)
            const canVideo = typeof VideoEncoder !== 'undefined' && typeof session.renderVideo === 'function' && !session.cmp;
            const box = document.createElement('div');
            box.className = 'rp-share';
            box.innerHTML = `<div class="rp-share-card" role="dialog" aria-label="${L('分享連結')}">
                <div class="rp-share-head"><b>🔗 ${L('分享連結')}</b><button type="button" class="rp-share-x" aria-label="${L('關閉')}">✕</button></div>
                <div class="rp-share-grid">
                    <div class="rp-share-prev">
                        <small>${L('貼到 Discord 等地方時的樣子')}</small>
                        <div class="rp-share-embed"><span>Hanabi</span><b>${esc(title)}</b><em>${esc(counts)}${replay.maxCombo ? ` · ${replay.maxCombo}x` : ''}</em>${thumbUrl ? `<img src="${thumbUrl}" alt="">` : ''}</div>
                    </div>
                    <div class="rp-share-side">
                        <p>${L('拿到連結的人點開就會在 Hanabi 的播放器看這個重播，不用下載任何東西。')}</p>
                        <label class="rp-opt rp-opt-check"><input type="checkbox" class="rp-share-t"> ${L('從目前的時間開始')} (${mmss})</label>
                        ${canVideo ? `<label class="rp-opt rp-opt-check"><input type="checkbox" class="rp-share-v"> ${L('附上影片（Discord 裡可以直接按播放）')}</label>
                        <p class="rp-note rp-share-vnote" hidden>${L('會先在這個瀏覽器把重播錄成影片（用你現在的畫面和皮膚），大約要歌曲長度的一半；好了才能複製連結，期間請不要關掉這個視窗。')}</p>` : ''}
                        <div class="rp-share-link"><input type="text" readonly value="${L('產生連結中…')}"><button type="button" class="rp-btn rp-share-copy" disabled>📋 ${L('複製')}</button></div>
                        <p class="rp-share-msg" aria-live="polite"></p>
                        <p class="rp-note">${L('會上傳這個重播檔和這張畫面，任何拿到連結的人都看得到；連結保留 30 天。')}</p>
                    </div>
                </div></div>`;
            root.appendChild(box);
            let abort = null; // the video being recorded, stopped when the window closes
            const close = () => { if (abort) abort.abort(); box.remove(); if (thumbUrl) URL.revokeObjectURL(thumbUrl); };
            box.querySelector('.rp-share-x').addEventListener('click', close);
            box.addEventListener('click', (e) => { if (e.target === box) close(); });
            const input = box.querySelector('.rp-share-link input'), copy = box.querySelector('.rp-share-copy'), msg = box.querySelector('.rp-share-msg'), withT = box.querySelector('.rp-share-t');
            let base = '', shareId = '', shareKey = '', busy = false;
            const show = () => { if (base && !busy) input.value = withT.checked && at ? `${base}?t=${at}` : base; };
            withT.addEventListener('change', show);
            copy.addEventListener('click', async () => {
                try { await navigator.clipboard.writeText(input.value); msg.textContent = L('已複製'); } catch { input.select(); msg.textContent = L('按 Ctrl+C 複製'); }
            });
            const b64 = async (blob) => { const u = new Uint8Array(await blob.arrayBuffer()); let bin = ''; for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(bin); };
            try {
                const res = await fetch('/.netlify/functions/replay-share', {
                    method: 'POST', headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ osr: await b64(new Blob([currentOsr])), thumb: thumb ? await b64(thumb) : null, meta: { ...meta, combo: replay.maxCombo, counts } }),
                });
                const j = await res.json().catch(() => ({}));
                if (!res.ok || !j.url) throw new Error(j.error || res.status);
                base = j.url; shareId = j.id; shareKey = j.key; show(); copy.disabled = false;
                const vBox = box.querySelector('.rp-share-v');
                if (vBox && j.video) { vBox.checked = true; vBox.disabled = true; msg.textContent = L('這個重播已經有影片了'); }
                else if (vBox) vBox.addEventListener('change', () => { if (vBox.checked) addVideo(vBox); });
            } catch (err) {
                console.warn('[replay] share', err);
                input.value = ''; msg.textContent = L('產生連結失敗，稍後再試');
            }
            /* The video (owner 2026-12-18): recorded here like the bot's 🎬 (renderVideo, 720p, about 90 MB at most),
               uploaded in parts; the link is copied only once it is there, as Discord reads a link once, when posted */
            async function addVideo(vBox) {
                const note = box.querySelector('.rp-share-vnote');
                busy = true; vBox.disabled = true; copy.disabled = true; if (note) note.hidden = false;
                const say = (t) => { input.value = t; };
                abort = new AbortController();
                try {
                    say(L('準備中…'));
                    const blob = await session.renderVideo({ width: 1280, height: 720, hud: prefs.hud === 'custom' ? 'custom' : 'game', signal: abort.signal,
                        onProgress: (q) => say(q < 0.03 ? L('準備中…') : L('錄影中 {0}%').replace('{0}', Math.round(q * 100))) });
                    if (!blob) throw new Error('no video');
                    const api = async (action, init, extra = '') => {
                        const res = await fetch(`/.netlify/functions/replay-share?action=${action}&id=${shareId}&key=${shareKey}${extra}`, init);
                        const d = await res.json().catch(() => ({}));
                        if (!res.ok) throw new Error(d.error || res.status);
                        return d;
                    };
                    await api('vstart', { method: 'POST' });
                    const PART = 16 * 1024 * 1024, n = Math.ceil(blob.size / PART), parts = [];
                    if (n > 8) throw new Error(L('影片太大了'));
                    for (let i = 0; i < n; i++) {
                        say(L('上傳中 {0}%').replace('{0}', Math.round((i / n) * 100)));
                        parts.push(await api('vpart', { method: 'PUT', body: blob.slice(i * PART, Math.min(blob.size, (i + 1) * PART)) }, `&n=${i + 1}`));
                    }
                    await api('vcomplete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ parts }) });
                    busy = false; abort = null; show(); copy.disabled = false;
                    msg.textContent = L('影片好了，可以貼到 Discord 了');
                } catch (err) {
                    console.warn('[replay] share video', err);
                    busy = false; abort = null; show(); copy.disabled = false; vBox.checked = false; vBox.disabled = false;
                    if (box.isConnected) msg.textContent = L('影片沒有做成，連結還是可以用（只有圖片）');
                }
            }
        }

        /* ===== two replays of one map, side by side (as mania-tracker does) ===== */
        const body2 = $('rp-body');
        const cmpBtn = $('rp-compare-btn');
        const timed = replay.mode === 3; // modes with hit timing (UR, early / late)
        const timingA = timed ? timingTimeline(prep) : () => ({ early: 0, late: 0, mean: 0 });
        const rateOf = (mods) => (mods & 64 || mods & 512 ? 1.5 : mods & 256 ? 0.75 : 1);
        const CMP_ROWS = [
            ['acc', L('準確率'), 'hi'], ...(timed ? [['ur', 'UR', 'lo']] : []),
            // more of the good judgements is better, fewer of the rest
            ...JUDGES.map((j) => [j, jl(j), ['MAX', '300', 'FRUIT', 'DROP', 'TINY'].includes(j) ? 'hi' : 'lo', R.JUDGE_COLOR[j]]),
            ...(timed ? [['early', L('偏早'), ''], ['late', L('偏晚'), ''], ['mean', L('平均偏差'), 'abs']] : []),
            ['pp', 'PP', 'hi'],
        ];
        function closeCompare() {
            session.cmp = null;
            if (prefs.hud === 'custom') { view.hud = 'custom'; startOwnHud(); }
            body2.classList.remove('rp-comparing');
            const h = $('rp-cmp'); if (h) h.remove();
        }
        async function startCompare(file) {
            const pick = $('rp-cmp-pick');
            const say = (msg) => { const el = pick && pick.querySelector('.rp-cmp-msg'); if (el) { el.textContent = msg; el.hidden = !msg; } };
            try {
                say(L('讀取中…'));
                const rB = window.replayFormats.parseOsr(await file.arrayBuffer());
                if (rB.beatmapMd5 !== replay.beatmapMd5) throw new Error(L('這個重播不是同一張譜面（或譜面版本不同）'));
                if (rateOf(rB.mods) !== rateOf(replay.mods)) throw new Error(L('兩個重播的倍速不同（例如一個有 DT），沒辦法並排比較'));
                if (rB.scoreId && rB.scoreId === replay.scoreId) throw new Error(L('這是同一份成績'));
                const prepB = prepareAligned(M, map, rB);
                if (prep.defaultSkin) prepB.defaultSkin = prep.defaultSkin;
                if ($('rp-start')) $('rp-start').hidden = true;
                session.cmp = { replay: rB, prep: prepB, ppAt: ppLookup(rB, prepB, bm.beatmap_id), timing: timed ? timingTimeline(prepB) : timingA, ppA: ppAt, scoreA: scoreTimeline(replay.mode, prep, replay.score), scoreB: scoreTimeline(rB.mode, prepB, rB.score) };
                // the second player's 遊戲畫面 HUD: their health, score, mods and break signs
                {
                    const hpB = hpOf(buildLifeBar(rB, prepB));
                    const modsB = hudModsOf(rB.mods);
                    modsB.forEach(modFallback);
                    session.cmp.hud = { prep: prepB, hp: hpB, score: session.cmp.scoreB, mods: modsB, sections: rB.mode !== 1 && window.replaySounds && window.replaySounds.breakSections ? window.replaySounds.breakSections(map, hpB) : [] };
                }
                if (pick) pick.remove();
                if (view.hud === 'custom') { view.hud = 'game'; if (window.replayHud) window.replayHud.stop(); }
                renderCompareHud();
                body2.classList.add('rp-comparing');
                lastCmp = '';
                return null;
            } catch (err) { const m = err && err.message ? err.message : String(err); say(m); return m; }
        }
        // the replay page starts a comparison of two scores it already has
        window.replayCompareWith = async (file) => {
            const err = await startCompare(file);
            if (err) { if (!$('rp-cmp-pick')) openComparePick(); const el = $('rp-cmp-pick')?.querySelector('.rp-cmp-msg'); if (el) { el.textContent = err; el.hidden = false; } }
        };
        window.replayOpenComparePick = () => { if (!$('rp-cmp-pick')) openComparePick(); };
        // the 🆚 render job: the second score by its osu! link / id; null when it worked, else the reason
        window.replayCompareWithScore = async (text) => {
            const ref = scoreRef(text);
            if (!ref) return L('看不懂這個網址，請貼 osu! 成績頁的網址（osu.ppy.sh/scores/…）或成績 ID');
            try { return await startCompare(await fetchScoreReplay(ref)); } catch (err) { return err && err.message ? err.message : String(err); }
        };
        function renderCompareHud() {
            const c = session.cmp;
            const old = $('rp-cmp'); if (old) old.remove();
            const flag = (r2, side) => `<span class="rp-cmp-who"><img class="rp-flag" id="rp-cmp-flag-${side}" alt="" hidden>${esc(r2.player)}</span>`;
            const wrap = document.createElement('div');
            wrap.className = 'rp-cmp is-broadcast';
            wrap.id = 'rp-cmp';
            const stats = M.stats(map, prep);
            const lenMs = ((Number(bm.total_length) || 0) * 1000) / (prep.rate || 1);
            wrap.innerHTML = `
                <div class="rp-bc-team is-a"><img class="rp-flag" id="rp-cmp-flag-a" alt="" hidden><div><b>${esc(replay.player)}</b><small id="rp-cmp-prof-a"></small></div></div>
                <div class="rp-bc-title"><b>${esc(map.metadata.Title || bm.title)}</b><small>${L('雙人比較')}</small></div>
                <div class="rp-bc-team is-b"><div><b>${esc(c.replay.player)}</b><small id="rp-cmp-prof-b"></small></div><img class="rp-flag" id="rp-cmp-flag-b" alt="" hidden></div>
                <button type="button" class="rp-cmp-close" id="rp-cmp-close" title="${L('結束比較')}" aria-label="${L('結束比較')}">✕</button>
                <div class="rp-bc-screenmods is-a">${modsHtml(replay.mods)}</div>
                <div class="rp-bc-screenmods is-b">${modsHtml(c.replay.mods)}</div>
                <div class="rp-bc-bar"><i class="rp-bc-push" id="rp-bc-push"></i><span class="rp-bc-diff" id="rp-bc-diff"></span></div>
                <div class="rp-bc-scores"><b class="is-a" id="rp-bc-sa">0</b><b class="is-b" id="rp-bc-sb">0</b></div>
                <div class="rp-bc-map" style="--cover:url('https://assets.ppy.sh/beatmaps/${encodeURIComponent(bm.beatmapset_id)}/covers/cover@2x.jpg')">
                    <b>${esc(map.metadata.Artist || bm.artist)} - ${esc(map.metadata.Title || bm.title)}</b>
                    <small>mapper <b>${esc(map.metadata.Creator || bm.creator)}</b> &nbsp; difficulty <b>${esc(map.metadata.Version || bm.version)}</b></small>
                </div>
                <dl class="rp-bc-stats">
                    ${stats.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}
                    <div><dt>Star Rating</dt><dd>${sr.toFixed(2)}</dd></div>
                    <div><dt>Length</dt><dd>${fmt(lenMs)}</dd></div>
                    <div><dt>BPM</dt><dd>${Math.round((Number(bm.bpm) || 0) * (prep.rate || 1))}</dd></div>
                </dl>
                <div class="rp-cmp-top" hidden>
                    <div class="rp-cmp-name is-a"><b>${flag(replay, 'a')}</b><small class="rp-cmp-pp-line" id="rp-cmp-prof-a"></small><small>${esc(modsLabel(replay.mods))}${replay.playedAt && !isNaN(replay.playedAt) ? ` · ${esc(replay.playedAt.toLocaleDateString())}` : ''}</small></div>
                    <div class="rp-cmp-map"><b>${esc(map.metadata.Title || bm.title)}</b><small>[${esc(map.metadata.Version || bm.version)}]</small></div>
                    <div class="rp-cmp-name is-b"><b>${flag(c.replay, 'b')}</b><small class="rp-cmp-pp-line" id="rp-cmp-prof-b"></small><small>${esc(modsLabel(c.replay.mods))}${c.replay.playedAt && !isNaN(c.replay.playedAt) ? ` · ${esc(c.replay.playedAt.toLocaleDateString())}` : ''}</small></div>
                    <button type="button" class="rp-cmp-close" id="rp-cmp-close" title="${L('結束比較')}" aria-label="${L('結束比較')}">✕</button>
                </div>
                <div class="rp-cmp-lead"><i id="rp-cmp-lead"></i></div>
                <dl class="rp-cmp-rows">${CMP_ROWS.map(([k, label, , col]) => `<div class="rp-cmp-row" data-k="${k}"><dd class="is-a" id="rp-cmp-a-${k}">–</dd><dt${col ? ` style="color:${col}"` : ''}>${label}</dt><dd class="is-b" id="rp-cmp-b-${k}">–</dd></div>`).join('')}</dl>`;
            wrap.insertAdjacentHTML('beforeend', compareResultsHtml());
            body2.appendChild(wrap);
            $('rp-cmp-close').addEventListener('click', closeCompare);
            wrap.querySelector('[data-act="again"]').addEventListener('click', () => clock.restart());
            wrap.querySelector('[data-act="end"]').addEventListener('click', closeCompare);
            // each player's flag and standing in this mode
            for (const [side, r2] of [['a', replay], ['b', c.replay]]) {
                osuFetch(`u=${encodeURIComponent(r2.player)}&type=string&m=${r2.mode}`).then((res) => {
                    const u = Array.isArray(res) ? res[0] : null;
                    if (!u) return;
                    const n = (v) => Number(v || 0).toLocaleString();
                    // no ranking (inactive or restricted accounts come back with 0) shows nothing
                    const line = Number(u.pp_rank) > 0 ? `${n(Math.round(Number(u.pp_raw) || 0))}pp · #${n(u.pp_rank)}` : '';
                    document.querySelectorAll(`#rp-cmp-prof-${side}, #rp-cmpr-prof-${side}`).forEach((el2) => { el2.textContent = line; });
                    if (u.country) {
                        document.querySelectorAll(`#rp-cmp-flag-${side}, #rp-cmpr-flag-${side}`).forEach((fl) => {
                            fl.src = `https://flagcdn.com/48x36/${String(u.country).toLowerCase()}.png`;
                            fl.alt = u.country; fl.title = u.country; fl.hidden = false;
                        });
                    }
                    document.querySelectorAll(`#rp-cmpr-av-${side}`).forEach((av) => { av.src = `https://a.ppy.sh/${encodeURIComponent(u.user_id)}`; av.hidden = false; });
                }).catch(() => {});
            }
        }
        // the results for both players, from what each replay recorded (as the game shows it)
        function compareResultsHtml() {
            const c = session.cmp;
            const sides = [['a', replay], ['b', c.replay]].map(([side, r2]) => {
                const rec = M.record(r2);
                const acc = accOf(rec);
                const rk = (r2.lazer && r2.lazer.rank ? ({ X: 'SS', XH: 'SS', SH: 'S' }[r2.lazer.rank] || r2.lazer.rank) : '') || (M.rank ? M.rank(rec, acc) : '');
                const silver = (r2.mods & (8 | 1024)) && (rk === 'SS' || rk === 'S');
                return { side, r2, rec, acc, rk, key: silver ? `${rk}H` : rk };
            });
            const [A, B] = sides;
            const win = A.r2.score === B.r2.score ? '' : A.r2.score > B.r2.score ? 'a' : 'b';
            const col = (x) => `
                <div class="rp-cmpr-side is-${x.side}${win === x.side ? ' is-winner' : ''}">
                    ${win === x.side ? `<span class="rp-cmpr-crown">👑 ${L('勝利')}</span>` : '<span class="rp-cmpr-crown is-empty"></span>'}
                    <div class="rp-cmpr-player"><img class="rp-cmpr-av" id="rp-cmpr-av-${x.side}" alt="" hidden>
                        <div><b><img class="rp-flag" id="rp-cmpr-flag-${x.side}" alt="" hidden>${esc(x.r2.player)}</b><small id="rp-cmpr-prof-${x.side}"></small></div></div>
                    <div class="rp-res-rank" data-rank="${x.key}">${x.rk}</div>
                    <div class="rp-cmpr-score">${(Number(x.r2.score) || 0).toLocaleString()}</div>
                    <div class="rp-cmpr-pair"><div><small>${L('準確率')}</small><b>${(x.acc * 100).toFixed(2)}%</b></div><div><small>${L('最大連擊')}</small><b>${x.r2.maxCombo.toLocaleString()}x</b></div></div>
                    <div class="rp-cmpr-counts">${JUDGES.map((j) => `<div><small style="color:${R.JUDGE_COLOR[j]}">${jl(j)}</small><b>${x.rec[j]}</b></div>`).join('')}</div>
                    <div class="rp-cmpr-pp"><b id="rp-cmpr-pp-${x.side}">–</b><small>pp</small></div>
                    <div class="rp-cmpr-mods">${esc(modsLabel(x.r2.mods))}</div>
                </div>`;
            return `<div class="rp-cmpr" id="rp-cmpr" hidden>
                <div class="rp-cmpr-card" role="dialog" aria-label="${L('結算')}">
                    <div class="rp-cmpr-head"><b>${esc(map.metadata.Artist || bm.artist)} - ${esc(map.metadata.Title || bm.title)}</b><small>[${esc(map.metadata.Version || bm.version)}]</small></div>
                    <div class="rp-cmpr-grid">${col(A)}<div class="rp-cmpr-vs">VS</div>${col(B)}</div>
                    ${win ? `<span class="rp-cmpr-wincrown is-${win}">👑 ${L('勝利')}</span>` : ''}
                    <div class="rp-res-actions">
                        <button type="button" class="rp-btn" data-act="again">↺ ${L('再看一次')}</button>
                        <button type="button" class="rp-btn" data-act="end">${L('結束比較')}</button>
                        <button type="button" class="rp-btn" onclick="openReplayViewer()">⏏ ${L('換一個重播')}</button>
                    </div>
                </div>
            </div>`;
        }
        function showCompareResults(on, fade, onCanvas) {
            const el2 = $('rp-cmpr');
            if (!el2) return;
            el2.classList.toggle('is-wide', !!onCanvas);
            if (el2.hidden === on) el2.hidden = !on;
            if (!on) return;
            el2.style.opacity = String(Math.max(0, Math.min(1, fade)));
            const end = prep.lastTime + 1;
            const pa = ppAt(end), pb = session.cmp.ppAt(end);
            $('rp-cmpr-pp-a').textContent = pa == null ? '–' : Math.round(pa).toLocaleString();
            $('rp-cmpr-pp-b').textContent = pb == null ? '–' : Math.round(pb).toLocaleString();
        }
        let lastBc = '';
        function updateBroadcast(scores, geo) {
            const wrap = $('rp-cmp');
            if (!wrap) return;
            const key = `${scores[0]}|${scores[1]}|${geo.top}|${geo.vh}|${geo.rightA}`;
            if (key === lastBc) return;
            lastBc = key;
            // the mod badges sit on each screen, under its score / accuracy / pp
            wrap.style.setProperty('--bc-mods-top', `${geo.top + geo.vh * 0.135 + 12}px`);
            wrap.style.setProperty('--bc-mods-h', `${Math.round(Math.max(22, Math.min(40, geo.vh * 0.06)))}px`);
            wrap.style.setProperty('--bc-right-a', `${geo.rightA + 10}px`);
            wrap.style.setProperty('--bc-right-b', `${geo.rightB + 10}px`);
            // the flags line up with the outer edges of the two screens below, the same on both sides
            wrap.style.setProperty('--bc-edge', `${geo.rightB}px`);
            wrap.style.setProperty('--bc-top', `${geo.top}px`);
            wrap.style.setProperty('--bc-bottom', `${geo.top + geo.vh}px`);
            const [a, b] = scores;
            $('rp-bc-sa').textContent = a.toLocaleString();
            $('rp-bc-sb').textContent = b.toLocaleString();
            $('rp-bc-sa').classList.toggle('is-lead', a > b);
            $('rp-bc-sb').classList.toggle('is-lead', b > a);
            // the push: from the middle toward the leader's side, longer the further ahead
            const d = a - b;
            const span = Math.max(50000, Math.max(a, b) * 0.15);
            const frac = Math.min(1, Math.abs(d) / span) * 50;
            const push = $('rp-bc-push');
            push.style.width = `${frac}%`;
            push.style.left = d >= 0 ? `${50 - frac}%` : '50%';
            push.className = `rp-bc-push ${d >= 0 ? 'is-a' : 'is-b'}`;
            const diff = $('rp-bc-diff');
            diff.textContent = d === 0 ? '' : `${d > 0 ? '-' : '-'}${Math.abs(d).toLocaleString()}`;
            diff.className = `rp-bc-diff ${d > 0 ? 'is-b' : 'is-a'}`;
        }
        let lastCmp = '';
        function updateCompareHud(sA, sB, t) {
            const c = session.cmp;
            const tA = timingA(t), tB = c.timing(t);
            const ppA = ppAt(t), ppB = c.ppAt(t);
            const val = {
                acc: [sA.acc, sB.acc], ur: [sA.ur, sB.ur],
                ...Object.fromEntries(JUDGES.map((j) => [j, [sA.counts[j], sB.counts[j]]])),
                early: [tA.early, tB.early], late: [tA.late, tB.late], mean: [tA.mean, tB.mean], pp: [ppA, ppB],
            };
            const key = JSON.stringify(val);
            if (key === lastCmp) return;
            lastCmp = key;
            const fmtV = (k, v) => (v == null ? '–' : k === 'acc' ? `${(v * 100).toFixed(2)}%` : k === 'ur' ? v.toFixed(1) : k === 'mean' ? `${v > 0 ? '+' : ''}${v.toFixed(1)}ms` : k === 'pp' ? Math.round(v).toLocaleString() : String(v));
            for (const [k, , better] of CMP_ROWS) {
                const [a, b] = val[k];
                const ea = $(`rp-cmp-a-${k}`), eb = $(`rp-cmp-b-${k}`);
                ea.textContent = fmtV(k, a); eb.textContent = fmtV(k, b);
                let win = 0;
                if (a != null && b != null && a !== b && better) {
                    if (better === 'hi') win = a > b ? -1 : 1;
                    else if (better === 'lo') win = a < b ? -1 : 1;
                    else if (better === 'abs') win = Math.abs(a) < Math.abs(b) ? -1 : 1;
                }
                ea.classList.toggle('is-win', win === -1); eb.classList.toggle('is-win', win === 1);
            }
            // the lead bar: pp share once known, accuracy until then
            const pa = ppA != null && ppB != null && ppA + ppB > 0 ? ppA / (ppA + ppB) : sA.acc + sB.acc > 0 ? sA.acc / (sA.acc + sB.acc) : 0.5;
            $('rp-cmp-lead').style.width = `${(pa * 100).toFixed(1)}%`;
        }
        function openComparePick() {
            const old = $('rp-cmp-pick'); if (old) { old.remove(); return; }
            const pick = document.createElement('div');
            pick.className = 'rp-cmp-pick';
            pick.id = 'rp-cmp-pick';
            pick.innerHTML = `
                <div class="rp-cmp-pick-card" role="dialog" aria-label="${L('雙人比較')}">
                    <button type="button" class="rp-menu-close" aria-label="${L('關閉')}">✕</button>
                    <b class="rp-cmp-pick-title">${L('選另一份成績來比較')}</b>
                    <small>${L('同一張譜面、倍速相同的成績才能比較。')}</small>
                    <form class="rp-url" id="rp-cmp-url"><input type="text" autocomplete="off" placeholder="${L('貼上 osu! 成績網址或成績 ID')}" aria-label="${L('貼上 osu! 成績網址或成績 ID')}"><button type="submit" class="rp-btn">${L('載入')}</button>
                        <label class="rp-btn">${L('上傳 .osr')}<input type="file" accept=".osr" hidden></label></form>
                    <p class="rp-cmp-msg rp-error" hidden></p>
                    <div class="rp-cmp-list"><p class="rp-note">${L('讀取排行榜…')}</p></div>
                </div>`;
            body2.appendChild(pick);
            pick.querySelector('.rp-menu-close').addEventListener('click', () => pick.remove());
            pick.addEventListener('click', (e) => { if (e.target === pick) pick.remove(); });
            const say = (msg) => { const el = pick.querySelector('.rp-cmp-msg'); el.textContent = msg; el.hidden = !msg; };
            pick.querySelector('input[type=file]').addEventListener('change', (e) => { const f = e.target.files && e.target.files[0]; if (f) startCompare(f); });
            pick.querySelector('#rp-cmp-url').addEventListener('submit', async (e) => {
                e.preventDefault();
                const ref = scoreRef(e.target.querySelector('input[type=text]').value);
                if (!ref) { say(L('看不懂這個網址，請貼 osu! 成績頁的網址（osu.ppy.sh/scores/…）或成績 ID')); return; }
                try { say(L('從 osu! 取得重播')); await startCompare(await fetchScoreReplay(ref)); } catch (err) { say(err.message); }
            });
            mapScores()
                .then((data) => {
                    const list = pick.querySelector('.rp-cmp-list');
                    const rate = rateOf(replay.mods);
                    const bits = { DT: 64, NC: 512, HT: 256 };
                    const rows = (data.scores || []).map((s, i) => [s, i]).filter(([s]) => s.replay !== false).map(([s, i]) => {
                        const sr = s.mods.reduce((acc, m) => acc | (bits[m] || 0), 0);
                        const ok = rateOf(sr) === rate && String(s.id) !== String(replay.scoreId) && String(s.legacyId) !== String(replay.scoreId);
                        return `<button type="button" class="rp-cmp-item" data-id="${s.id}"${ok ? '' : ' disabled'} title="${ok ? '' : esc(L('倍速不同或是同一份成績'))}">
                            <span class="rp-cmp-rank">#${i + 1}</span>
                            ${s.user && s.user.avatar ? `<img src="${esc(s.user.avatar)}" alt="" loading="lazy">` : '<i></i>'}
                            <b>${esc(s.user ? s.user.name : '?')}</b>
                            <span class="rp-cmp-mods">${esc(s.mods.join('') || 'NM')}</span>
                            <span>${(s.acc * 100).toFixed(2)}%</span>
                            <span class="rp-cmp-pp">${s.pp ? `${Math.round(s.pp)}pp` : ''}</span>
                        </button>`;
                    });
                    list.innerHTML = rows.length ? rows.join('') : `<p class="rp-note">${L('排行榜上沒有可以下載重播的成績')}</p>`;
                    list.querySelectorAll('.rp-cmp-item:not([disabled])').forEach((b) => b.addEventListener('click', async () => {
                        try { say(L('從 osu! 取得重播')); await startCompare(await fetchScoreReplay({ id: b.dataset.id })); } catch (err) { say(err.message); }
                    }));
                })
                .catch(() => { pick.querySelector('.rp-cmp-list').innerHTML = `<p class="rp-note">${L('讀不到排行榜，可以貼成績網址或上傳 .osr')}</p>`; });
        }
        if (cmpBtn) cmpBtn.addEventListener('click', openComparePick);

        // the counts follow the top-right block down (taiko keeps them under its lane)
        if (replay.mode !== 1 && typeof ResizeObserver === 'function') {
            const topBox = $('rp-hud-top'), stats = $('rp-hud-stats');
            const place = () => { stats.style.top = `${topBox.offsetTop + topBox.offsetHeight + 8}px`; };
            new ResizeObserver(place).observe(topBox);
            place();
        }
        // the time pie: how far through the map (first object to last)
        const pieEl = $('rp-pie'), ppEl = $('rp-pp');
        const pieFrom = first, pieTo = Math.max(first + 1, prep.lastTime);
        let lastPie = -1;
        const drawPie = (t) => {
            const f = Math.max(0, Math.min(1, (t - pieFrom) / (pieTo - pieFrom)));
            const q = Math.round(f * 400) / 400;
            if (q === lastPie) return;
            lastPie = q;
            if (q <= 0) { pieEl.setAttribute('d', ''); return; }
            if (q >= 1) { pieEl.setAttribute('d', 'M18 18 m-15.5 0 a15.5 15.5 0 1 0 31 0 a15.5 15.5 0 1 0 -31 0'); return; }
            const a = q * Math.PI * 2 - Math.PI / 2;
            const x = 18 + 15.5 * Math.cos(a), y = 18 + 15.5 * Math.sin(a);
            pieEl.setAttribute('d', `M18 18 L18 2.5 A15.5 15.5 0 ${q > 0.5 ? 1 : 0} 1 ${x.toFixed(2)} ${y.toFixed(2)} Z`);
        };
        // the pp as the replay goes: worked out on the server in one pass
        let lastPp = null;
        const ppAt = ppLookup(replay, prep, bm.beatmap_id, (v) => { if ($('rp-start-pp')) $('rp-start-pp').textContent = v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }); });
        hudA.pp = ppAt; // the game view's pp under the accuracy
        let lastShown = '';
        session.cmp = null;
        let lastStats = { combo: 0, acc: 1, counts: Object.fromEntries(JUDGES.map((j) => [j, 0])), ur: 0, lMiss: 0, rMiss: 0 };
        const resultsData = {
            mode: replay.mode, record, replay, rank: rankImage, acc: accOf(record), bg, lifeBar,
            title: `${map.metadata.Artist || bm.artist} - ${map.metadata.Title || bm.title} [${map.metadata.Version || bm.version}]`,
            line2: `${L('譜面作者')}: ${map.metadata.Creator || bm.creator}`,
            line3: `${L('遊玩者')}: ${replay.player}${played ? ` · ${played}` : ''}`,
        };
        function resultsDataFor(r2, p2) {
            const rec = M.record(r2);
            const acc = accOf(rec);
            const rb = (r2.lazer && r2.lazer.rank ? ({ X: 'SS', XH: 'SS', SH: 'S' }[r2.lazer.rank] || r2.lazer.rank) : '') || (M.rank ? M.rank(rec, acc) : '');
            const sv = (r2.mods & (8 | 1024)) && (rb === 'SS' || rb === 'S');
            let lb = String(r2.lifeBar || '').split(',').map((x) => { const [a, b] = x.split('|'); return { t: Number(a), hp: Number(b) }; }).filter((x) => Number.isFinite(x.t) && Number.isFinite(x.hp));
            if (lb.length < 2 && r2.mode === 0) {
                let hp = 1;
                lb = [{ t: 0, hp }];
                for (const e of p2.events) {
                    if (!e.count) continue;
                    const q = { 300: 1, 100: 0.5, 50: 0.2, MISS: -1 }[e.result];
                    hp = Math.min(1, Math.max(0, hp + (q > 0 ? 0.02 * q : q * 0.08)));
                    lb.push({ t: e.jt, hp });
                }
            }
            if (lb.length < 2 && r2.mode === 1) lb = taikoLife(p2.events, Number(p2.diff && p2.diff.hp != null ? p2.diff.hp : map.hp) || 5);
            if (lb.length < 2 && r2.mode === 2) {
                let hp = 1;
                lb = [{ t: 0, hp }];
                for (const o of p2.flat) {
                    if (o.kind === 'banana') continue;
                    const q = o.caught ? (o.kind === 'tiny' ? 0.3 : 1) : o.kind === 'tiny' ? -0.3 : -1;
                    hp = Math.min(1, Math.max(0, hp + (q > 0 ? 0.02 * q : q * 0.08)));
                    lb.push({ t: o.time, hp });
                }
            }
            if (lb.length < 2 && r2.mode === 3) {
                let hp = 1;
                lb = [{ t: p2.events.length ? p2.events[0].judgedAt : 0, hp }];
                for (const e of p2.events) {
                    const q = { MAX: 1, 300: 1, 200: 0.6, 100: 0.3, 50: 0, MISS: -1 }[e.judge];
                    hp = Math.min(1, Math.max(0, hp + (q > 0 ? 0.02 * q : q * 0.08)));
                    lb.push({ t: e.judgedAt, hp });
                }
            }
            const pl = r2.playedAt && !isNaN(r2.playedAt) ? r2.playedAt.toLocaleDateString() : '';
            return {
                mode: r2.mode, record: rec, replay: r2, rank: (rb === 'SS' ? 'X' : rb) + (sv ? 'H' : ''), acc, bg, lifeBar: lb,
                title: `${map.metadata.Title || bm.title} [${map.metadata.Version || bm.version}]`,
                line2: `${L('譜面作者')}: ${map.metadata.Creator || bm.creator}`,
                line3: `${L('遊玩者')}: ${r2.player}${pl ? ` · ${pl}` : ''}`,
            };
        }
        // two ranking screens side by side, each in its half; the winner framed in its colour
        function drawCompareRanking(fadeIn) {
            const c = session.cmp;
            if (!c.resA) { c.resA = resultsDataFor(replay, prep); c.resB = resultsDataFor(c.replay, c.prep); }
            c.resA.pp = ppAt(prep.lastTime + 1);
            c.resB.pp = c.ppAt(c.prep.lastTime + 1);
            // each half laid out as wide as the single-player screen would be, then scaled into its half
            const uFull = Math.min(view.h / 768, view.w / 1024);
            c.resA.minWidth = c.resB.minWidth = view.w / uFull;
            const half = view.w / 2;
            const win = replay.score === c.replay.score ? '' : replay.score > c.replay.score ? 'a' : 'b';
            [['a', c.resA, 0, '#f472b6'], ['b', c.resB, half, '#5fb4ff']].forEach(([side, data, x, col]) => {
                ctx.save();
                ctx.translate(x, 0);
                ctx.beginPath(); ctx.rect(0, 0, half, view.h); ctx.clip();
                window.replayResults.drawResults(ctx, { ...view, w: half }, data);
                ctx.fillStyle = col;
                ctx.fillRect(0, 0, half, 4);
                if (win === side) { ctx.strokeStyle = col; ctx.lineWidth = 6; ctx.strokeRect(3, 3, half - 6, view.h - 6); }
                ctx.restore();
            });
            ctx.fillStyle = 'rgba(255,255,255,0.25)';
            ctx.fillRect(half - 1, 0, 2, view.h);
            blackOver(1 - fadeIn);
        }
        /* the ranking screen's and the game view's HUD images (health bar, score font, mod icons). Returns when they are
           in (view.skinReady): the 🎬 recorder waits for it, else a piece of the video could start before they arrived
           and show the default HUD for its whole length (a friend's catch video 2026-12-14: 54 s to 123 s) */
        const loadRankSkin = (sk) => {
            view.rankSkin = null;
            const a = (sk ? sk.forRanking() : window.replaySkin.loadDefaultRanking()).then((v) => { view.rankSkin = v; }).catch(() => window.replaySkin.loadDefaultRanking().then((v) => { view.rankSkin = v; }));
            // the game view's health bar and mod icons
            view.hudSkin = null;
            const b = (sk ? sk.forHud() : window.replaySkin.loadDefaultHud()).then((v) => { view.hudSkin = v; }).catch(() => window.replaySkin.loadDefaultHud().then((v) => { view.hudSkin = v; }));
            view.skinReady = Promise.all([a, b]).catch(() => {});
            return view.skinReady;
        };
        loadRankSkin(savedSkins[replay.mode]);
        /* the background video (muted) follows the song: it starts at its offset, runs at
           the song's speed, is put back in place when it drifts, and pauses with it;
           before it starts, after it ends, or switched off in ⚙, the still background */
        let bgVideo = null;
        if (video) {
            bgVideo = document.createElement('video');
            bgVideo.muted = true; bgVideo.playsInline = true; bgVideo.preload = 'auto';
            bgVideo.src = video.url;
            // its width / height then say the picture's size, as an image's do, for the modes' drawing
            bgVideo.addEventListener('loadedmetadata', () => { bgVideo.width = bgVideo.videoWidth; bgVideo.height = bgVideo.videoHeight; });
            bgVideo.addEventListener('error', () => { bgVideo = null; view.bg = bg; });
            session.bgVideo = bgVideo;
        }
        const syncVideo = (t, running) => {
            const v = bgVideo;
            if (!v || prefs.bgVideo === false) { if (v && !v.paused) v.pause(); view.bg = bg; return; }
            const vt = (t - video.offset) / 1000;
            if (vt < 0 || (v.duration && vt >= v.duration)) { if (!v.paused) v.pause(); view.bg = bg; return; }
            view.bg = v.readyState >= 2 && v.width ? v : bg;
            const rate = audio.playbackRate || 1;
            if (running && !seeking) {
                if (v.paused) v.play().catch(() => {});
                // far off: jump; a little off: run 5% faster or slower until it is back
                const off = v.currentTime - vt;
                if (!v.seeking && Math.abs(off) > 0.5) v.currentTime = vt;
                const want = Math.abs(off) > 0.03 ? rate * (off < 0 ? 1.05 : 0.95) : rate;
                if (Math.abs(v.playbackRate - want) > 1e-3) v.playbackRate = want;
            } else {
                if (v.playbackRate !== rate) v.playbackRate = rate;
                if (!v.paused) v.pause();
                if (!v.seeking && Math.abs(v.currentTime - vt) > 0.04) v.currentTime = vt;
            }
        };
        let skinSkip = false; // this frame drew the skin's skip image
        const tick = () => {
            if (uprightPhone && uprightPhone.matches && clock.running()) { clock.toggle(); pausedUpright = true; }
            const t = clock.now();
            playSounds(t, clock.running());
            syncVideo(t, clock.running());
            // the way out follows the clock, so it pauses, seeks and ends with the timeline
            const atEnd = t >= outroAt && !seeking;
            if (!atEnd) resultsDismissed = false;
            const el = !atEnd || resultsDismissed ? -1 : (t - outroAt) / (audio.playbackRate || 1);
            const showResAll = el >= OUTRO.rank;
            const showRes = showResAll && !session.cmp;
            if (resultsEl.hidden === showRes) resultsEl.hidden = !showRes;
            const cmpWide = !!(session.cmp && showResAll && view.rankSkin && view.w >= 640);
            if (session.cmp) showCompareResults(showResAll, (el - OUTRO.rank) / OUTRO.rankIn, cmpWide);
            // wide views get osu!'s own ranking screen on the canvas; narrow ones the card
            const wide = showRes && view.rankSkin && view.w >= 640;
            resultsEl.classList.toggle('is-wide', !!wide);
            $('rp-body').classList.toggle('rp-show-results', !!wide);
            ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
            let s;
            if (cmpWide) {
                drawCompareRanking(Math.max(0, Math.min(1, (el - OUTRO.rank) / OUTRO.rankIn)));
                s = lastStats;
            } else if (wide) {
                resultsData.pp = ppAt(prep.lastTime + 1);
                const out = window.replayResults.drawResults(ctx, view, resultsData);
                const acts = $('rp-res-actions');
                acts.style.top = `${Math.round(out.actions.top)}px`;
                acts.style.right = `${Math.round(out.actions.right)}px`;
                const inP = (el - OUTRO.rank) / OUTRO.rankIn;
                blackOver(1 - inP); // the ranking screen fades in from black
                acts.style.opacity = String(Math.max(0, Math.min(1, inP)));
                s = lastStats;
            } else {
                if (session.cmp) {
                    // a tournament-broadcast frame: names in the corners, two 4:3 game
                    // screens side by side, the score bar and the map below
                    const W2 = view.w, H2 = view.h;
                    const head = 96, below = 176; // above: the names; under the screens: the score bar, the scores, the map
                    const vh = Math.max(120, Math.min((W2 / 2 - 24) * 0.75, H2 - head - below));
                    // the whole frame centred top to bottom when the screens are width-bound
                    const top = Math.round(Math.max(head, (H2 - vh - below - head) / 2 + head));
                    const vw = vh * 4 / 3;
                    const gap = Math.max(12, (W2 - vw * 2) / 3);
                    const xs = [gap, W2 - gap - vw];
                    // the backdrop: the map's background, dim
                    ctx.fillStyle = '#05040a'; ctx.fillRect(0, 0, W2, H2);
                    if (bg) { const sc = Math.max(W2 / bg.width, H2 / bg.height); ctx.globalAlpha = 0.28; ctx.drawImage(bg, (W2 - bg.width * sc) / 2, (H2 - bg.height * sc) / 2, bg.width * sc, bg.height * sc); ctx.globalAlpha = 1; }
                    const side = { ...view, deferMeter: false, w: vw, h: vh, maxField: vw * 0.72 };
                    const sides = [[prep, replay, xs[0], '#f472b6'], [session.cmp.prep, session.cmp.replay, xs[1], '#5fb4ff']];
                    const st = sides.map(([pp2, rr, x]) => {
                        ctx.save(); ctx.translate(x, top); ctx.beginPath(); ctx.rect(0, 0, vw, vh); ctx.clip();
                        const out = M.draw(ctx, side, pp2, t);
                        ctx.restore();
                        return out;
                    });
                    s = st[0];
                    const sB = st[1];
                    const scores = [session.cmp.scoreA(t), session.cmp.scoreB(t)];
                    const pps = [ppAt(t), session.cmp.ppAt(t)];
                    const gameHud = view.hud === 'game';
                    body2.classList.toggle('rp-cmp-game', gameHud);
                    sides.forEach(([, rr, x, col], i) => {
                        if (gameHud) {
                            // 遊戲畫面 (the user's choice A): each screen just as stable shows it, with
                            // the HUD of its own player (health, the skin's score and accuracy, the
                            // skin's mod icons, std's combo); no counts or pp on the screens
                            ctx.save(); ctx.translate(x, top); ctx.beginPath(); ctx.rect(0, 0, vw, vh); ctx.clip();
                            const sv = { ...side, hudInset: 0 };
                            drawGameHud(ctx, sv, t, st[i] || {}, i ? session.cmp.hud : hudA);
                            if (replay.mode === 0) drawCombo(st[i] || {}, vh, i ? 'b' : 'a');
                            ctx.restore();
                            ctx.save();
                            ctx.shadowColor = 'rgba(0,0,0,0.8)'; ctx.shadowBlur = 4;
                            ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
                            ctx.font = `italic 800 ${Math.round(vh * 0.065)}px system-ui, sans-serif`;
                            ctx.fillStyle = col;
                            ctx.fillText(rr.player, x + vw - 10, top + vh - 8);
                            ctx.restore();
                            ctx.fillStyle = col; ctx.fillRect(x, top - 3, vw, 3);
                            return;
                        }
                        // on each screen: score and accuracy top right, the name bottom right (as in-game)
                        ctx.save();
                        ctx.fillStyle = 'rgba(255,255,255,0.95)'; ctx.textAlign = 'right'; ctx.textBaseline = 'top';
                        ctx.shadowColor = 'rgba(0,0,0,0.8)'; ctx.shadowBlur = 4;
                        ctx.font = `800 ${Math.round(vh * 0.07)}px system-ui, sans-serif`;
                        ctx.fillText(String(scores[i]).padStart(8, '0'), x + vw - 10, top + 6);
                        ctx.font = `700 ${Math.round(vh * 0.04)}px system-ui, sans-serif`;
                        const acc = `${(st[i].acc * 100).toFixed(2)}%`;
                        ctx.fillText(acc + (pps[i] != null ? `  ·  ${Math.round(pps[i])}pp` : ''), x + vw - 10, top + 8 + vh * 0.075);
                        ctx.font = `italic 800 ${Math.round(vh * 0.065)}px system-ui, sans-serif`;
                        ctx.fillStyle = col; ctx.textBaseline = 'bottom';
                        ctx.fillText(rr.player, x + vw - 10, top + vh - 8);
                        ctx.restore();
                        // combo and best combo bottom left, as on the single-player screen
                        ctx.save(); ctx.translate(x, top); ctx.beginPath(); ctx.rect(0, 0, vw, vh); ctx.clip();
                        drawCombo(st[i] || {}, vh, i ? 'b' : 'a');
                        ctx.restore();
                        drawSideCounts(st[i] || {}, x, top, vw, vh);
                        ctx.fillStyle = col; ctx.fillRect(x, top - 3, vw, 3);
                    });
                    updateBroadcast(scores, { top, vh, below, rightA: W2 - (xs[0] + vw), rightB: W2 - (xs[1] + vw) });
                    updateCompareHud(s, sB, t);
                } else {
                    view.deferMeter = true; // the UR bar goes on top of everything (as stable)
                    s = M.draw(ctx, view, prep, t);
                    if (prefs.border !== false) drawFieldBorder(ctx, view);
                    if (view.hud === 'game') drawGameHud(ctx, view, t, s);
                    else if (view.hud === 'custom') drawPlayEvents(ctx, view, t, s);
                    // a custom layout draws its own parts over the canvas (no canvas HUD then)
                    const ownHud = view.hud === 'custom';
                    if (!ownHud && prefs.board !== false) drawBoard(ctx, view, t, s);
                    // (stable has the bottom-left combo in standard only: the other modes show theirs on the play)
                    if (!ownHud && (view.hud !== 'game' || replay.mode === 0)) drawCombo(s);
                    if (ownHud) view.meterQueued = null;
                    else if (window.replayHitMeter) window.replayHitMeter.flush(ctx, view);
                    skinSkip = drawSkip(ctx, view, t);
                }
                if (el >= 0) {
                    bgOnly(Math.min(1, el / OUTRO.fade)); // the play fades out, the background comes up
                    if (!showRes) blackOver((el - OUTRO.black) / (OUTRO.rank - OUTRO.black));
                }
            }
            lastStats = s;
            // the HUD fades with the play
            $('rp-body').style.setProperty('--rp-outro', el >= 0 ? String(Math.max(0, 1 - el / OUTRO.fade)) : '1');
            const key = `${s.acc}|${s.ur}|${s.lMiss}|${s.rMiss}|${JUDGES.map((j) => s.counts[j]).join()}`;
            if (key !== lastShown) {
                lastShown = key;
                accEl.textContent = `${(s.acc * 100).toFixed(2)}%`;
                if (urEl) urEl.textContent = s.ur.toFixed(0);
                if (lEl) lEl.textContent = s.lMiss;
                if (rEl) rEl.textContent = s.rMiss;
                for (const j of JUDGES) countEls[j].textContent = s.counts[j];
            }
            drawPie(t);
            const ppNow = ppAt(t);
            if (ppNow !== lastPp) { lastPp = ppNow; ppEl.textContent = ppNow == null ? '–' : Math.round(ppNow).toLocaleString(); }
            {
                const showSkip = t < skipUntil;
                if (skipBtn.hidden === showSkip) skipBtn.hidden = !showSkip;
                if (skipBtn.classList.contains('rp-skip-img') !== skinSkip) {
                    skipBtn.classList.toggle('rp-skip-img', skinSkip);
                    if (!skinSkip) skipBtn.style.width = skipBtn.style.height = '';
                }
                skinSkip = false;
            }
            timeEl.textContent = fmtReal(t);
            seekNow.textContent = timeEl.textContent;
            if (!seeking) seek.value = String(Math.round(((t - START) / span()) * 1000));
            session.raf = requestAnimationFrame(tick);
        };
        session.raf = requestAnimationFrame(tick);

        /* ----- the replay as a video file (for Discord) -----
           Drawn frame by frame as fast as the computer can (not in real time),
           encoded with WebCodecs (H.264 + AAC) into an mp4 by mp4-muxer
           (js/vendor/mp4-muxer.js, MIT). The sound is mixed offline: the
           music at the replay's speed and every hit sound at its time.
           opts: { width, height, fps, bitrate, onProgress(0..1), signal } → Blob
           opts.parts / opts.part (the Discord recorder, method A, owner 2026-12-12): the video is cut into up to
           `parts` pieces by frame (fewer for a short map: one per 40 s), recorded side by side on separate
           machines and joined with ffmpeg (scripts/render-job.mjs). This call makes piece `part` only: a
           picture-only mp4 starting on a key frame, its timestamps from 0; piece 0 also gives the whole sound
           (out.audio, a sound-only mp4). A later piece first draws 2 s before its start without keeping them, so
           what builds up over time (the HUD's motion, hit lighting, the meter) matches the piece before.
           Resolves with null when the map is too short for this piece. out.plan = { parts, part, from, to } */
        const yieldNow = () => new Promise((r) => { const ch = new MessageChannel(); ch.port1.onmessage = () => r(); ch.port2.postMessage(0); });
        session.renderVideo = async function renderVideo(opts = {}) {
            const W = opts.width || 1920, H = opts.height || 1080, FPS = opts.fps || 60; // 1080p60 (videos play from our own storage: no Discord size limit)
            const rate = prep.rate || 1;
            if (view.skinReady) await view.skinReady; // the HUD's skin images first (see loadRankSkin)
            const hudReset = () => { for (const k in comboAnim) delete comboAnim[k]; hudA.roll = null; };
            hudReset();
            const INTRO_S = 3; // the opening card, in real seconds, silent
            // the play starts once the card is gone, with the music (owner 2026-12-27), from the song's own start; a first note
            // more than LEAD_S away: that long before it, the music fading in
            const LEAD_S = 10;
            const tStart = Math.max(START, first - LEAD_S * 1000 * rate);
            const t0 = tStart - INTRO_S * 1000 * rate;
            const tPlayEnd = prep.lastTime + 1500 * rate;
            const RESULTS_S = 5; // the ranking screen at the end, in real seconds
            const playSecs = (tPlayEnd - t0) / rate / 1000;
            // opts.previewSecs: only the first seconds (to check the opening without recording a whole map)
            const total = opts.previewSecs ? Math.min(opts.previewSecs, playSecs + RESULTS_S) : playSecs + RESULTS_S;
            const nFrames = Math.ceil(total * FPS);
            const say = (p) => { if (opts.onProgress) opts.onProgress(Math.max(0, Math.min(1, p))); };
            // a piece of the video (method A): frames [fromF, toF)
            const PARTS = opts.parts > 1 ? Math.max(1, Math.min(opts.parts | 0, Math.floor(total / 40))) : 1;
            const PART = opts.parts > 1 ? opts.part | 0 : 0;
            if (PART >= PARTS) return null;
            // piece 0 also makes the whole sound track, so it gets a smaller share (GitHub 2026-12-12: it ended ~40 s after the rest)
            const W0 = PARTS > 1 ? 0.8 : 1, cut = (k) => (k <= 0 ? 0 : k >= PARTS ? nFrames : Math.floor(((W0 + k - 1) / (W0 + PARTS - 1)) * nFrames));
            const fromF = cut(PART), toF = cut(PART + 1);
            const pieces = opts.parts > 1; // picture and sound in separate files
            const withSound = PART === 0;
            const WARM = PART > 0 ? 2 * FPS : 0;
            if (opts.onPlan) opts.onPlan({ parts: PARTS, part: PART, from: fromF, to: toF });
            if (!window.VideoEncoder || !window.AudioEncoder) throw new Error(L('這個瀏覽器不支援錄製影片，請用最新版的 Chrome 或 Edge'));
            if (!window.Mp4Muxer) {
                await new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = 'js/vendor/mp4-muxer.js'; sc.onload = res; sc.onerror = () => rej(new Error('mp4-muxer')); document.head.appendChild(sc); });
            }
            const vCodec = 'avc1.64002A';
            // Discord shows a linked video only up to about 100 MB (2026-12-17: a 147 MB one got no preview):
            // long maps get a lower bitrate so the file stays near 90 MB; 8 Mbps at most, 2 Mbps at least
            const fitBitrate = Math.max(2_000_000, Math.min(8_000_000, Math.floor((90e6 * 8) / (playSecs + 10)) - 200_000));
            const vCfg = { codec: vCodec, width: W, height: H, bitrate: opts.bitrate || fitBitrate, framerate: FPS, latencyMode: 'quality' };
            if (!(await VideoEncoder.isConfigSupported(vCfg)).supported) throw new Error(L('這個瀏覽器不支援錄製影片，請用最新版的 Chrome 或 Edge'));
            const SR = 48000;
            const aCfg = { codec: 'mp4a.40.2', sampleRate: SR, numberOfChannels: 2, bitrate: 160_000 };
            let aacOk = (await AudioEncoder.isConfigSupported(aCfg).catch(() => ({ supported: false }))).supported;
            // Chrome on Linux (the GitHub Actions recorder, scripts/render-job.mjs) has no AAC encoder: Opus there,
            // which the recorder turns into AAC with ffmpeg afterwards (phones play AAC)
            let aCodec = 'aac';
            if (!aacOk && (await AudioEncoder.isConfigSupported({ ...aCfg, codec: 'opus' }).catch(() => ({ supported: false }))).supported) { aCfg.codec = 'opus'; aCodec = 'opus'; aacOk = true; }

            // ---- sound: music + hit sounds, mixed offline ----
            say(0);
            const actx = new OfflineAudioContext(2, withSound ? Math.ceil(total * SR) : SR, SR);
            const master = actx.createGain(); master.connect(actx.destination);
            if (withSound) try {
                const music = await actx.decodeAudioData(await (await fetch(audioUrl)).arrayBuffer());
                const src = actx.createBufferSource();
                // DT / HT keep the song's pitch, as in the game: the music is time-stretched
                // (js/replay/stretch.js) and played at its own rate. NC (512) is meant to sound
                // higher, so it keeps the plain faster playback.
                let stretched = false;
                if (rate !== 1 && !(replay.mods & 512) && window.replayStretch) {
                    const chans = Array.from({ length: music.numberOfChannels }, (_, i) => music.getChannelData(i));
                    const outCh = await window.replayStretch(chans, rate, music.sampleRate, yieldNow);
                    const buf = actx.createBuffer(outCh.length, outCh[0].length, music.sampleRate);
                    outCh.forEach((d, i) => buf.copyToChannel(d, i));
                    src.buffer = buf; src.playbackRate.value = 1; stretched = true;
                } else { src.buffer = music; src.playbackRate.value = rate; }
                const g = actx.createGain(); const musicVol = Math.max(0.05, prefs.music * prefs.music) * 0.8; g.gain.value = musicVol; // sliders are squared (earVol)
                src.connect(g); g.connect(master);
                // the song starts where the video's time reaches 0 (before that: silence);
                // the offset is in the buffer's own seconds (a stretched buffer is 1/rate as long)
                const tm = tStart - (Math.max(-300, Math.min(300, Number(prefs.audioOffset) || 0))); // the music offset, as in the player
                src.start(INTRO_S + Math.max(0, -tm / 1000 / rate), Math.max(0, tm / 1000) / (stretched ? rate : 1));
                if (tStart > 0) { g.gain.setValueAtTime(0, INTRO_S); g.gain.linearRampToValueAtTime(musicVol, INTRO_S + 1); }
                // the music fades out under the ranking screen
                g.gain.setValueAtTime(musicVol, playSecs);
                g.gain.linearRampToValueAtTime(0, total);
            } catch { /* a silent video rather than none */ }
            // one-shot hit sounds are added into the mix afterwards (below), not as audio nodes: thousands of
            // nodes made the offline render slower than real time (a mania map's 30 s took 28 s)
            const shots = [];
            let fxGain = 0;
            if (withSound && window.replaySounds && sounds.length) {
                const skin = savedSkins[replay.mode];
                const bufs = new Map();
                const loops = sounds.loops || [];
                for (const name of new Set(sounds.concat(loops).flatMap((x) => x.names))) {
                    const data = await window.replaySounds.sampleData(skin, name, map.samples);
                    if (data) { try { bufs.set(name, await actx.decodeAudioData(data)); } catch { /* skip */ } }
                }
                const fx = actx.createGain(); fx.gain.value = Math.max(0.05, prefs.fx * prefs.fx) * 0.8; fx.connect(master);
                fxGain = fx.gain.value;
                // in seconds of the video (ev.t is in the song's ms), plus stable's lag
                const lag = (window.replaySounds.STABLE_LAG_MS || 0) / 1000;
                const secOf = (ms) => (ms - t0) / rate / 1000 + lag;
                for (const ev of sounds) {
                    if (ev.t < tStart || ev.t > tPlayEnd) continue;
                    const at = secOf(ev.t);
                    for (const n of ev.names) {
                        const b = bufs.get(n); if (b) shots.push({ b, at, rate: ev.rate || 1, vol: Math.max(0, Math.min(1, ev.vol)) });
                    }
                }
                // held sounds: slider slides, spinnerspin (its pitch stepped every 50 ms of the song)
                const modulate = !(skin && skin.ini && skin.ini.general && String(skin.ini.general.SpinnerFrequencyModulate).trim() === '0');
                for (const lp of loops) {
                    if (lp.end < tStart || lp.t > tPlayEnd) continue;
                    const from = Math.max(lp.t, tStart), to = Math.min(lp.end, tPlayEnd);
                    for (const n of lp.names) {
                        const b = bufs.get(n); if (!b) continue;
                        const sn = actx.createBufferSource(); sn.buffer = b; sn.loop = true;
                        if (lp.pitch && modulate) for (let st = from; st < to; st += 50) sn.playbackRate.setValueAtTime(lp.pitch(st), secOf(st));
                        const gv = actx.createGain(); gv.gain.value = Math.max(0, Math.min(1, lp.vol));
                        sn.connect(gv); gv.connect(fx); sn.start(secOf(from)); sn.stop(secOf(to));
                    }
                }
            }
            const mixed = withSound ? await actx.startRendering() : null;
            // the hit sounds, as an AudioBufferSourceNode would play them (mono to both sides, rate by
            // linear interpolation), into the rendered music
            if (shots.length) {
                const outL = mixed.getChannelData(0), outR = mixed.getChannelData(1), len = mixed.length;
                for (const sh of shots) {
                    const g = fxGain * sh.vol; if (!g) continue;
                    const inL = sh.b.getChannelData(0), inR = sh.b.numberOfChannels > 1 ? sh.b.getChannelData(1) : inL;
                    const start = Math.round(sh.at * SR), step = sh.rate * (sh.b.sampleRate / SR);
                    const n = Math.floor((inL.length - 1) / step);
                    for (let k = 0; k <= n; k++) {
                        const o = start + k; if (o < 0) continue; if (o >= len) break;
                        const x = k * step, i = x | 0, f = x - i;
                        outL[o] += g * (inL[i] + (inL[i + 1 === inL.length ? i : i + 1] - inL[i]) * f);
                        outR[o] += g * (inR[i] + (inR[i + 1 === inR.length ? i : i + 1] - inR[i]) * f);
                    }
                }
            }
            say(0.03);

            // ---- the file ----
            const M4 = window.Mp4Muxer;
            const target = new M4.ArrayBufferTarget();
            const muxer = new M4.Muxer({
                target, fastStart: 'in-memory',
                video: { codec: 'avc', width: W, height: H, frameRate: FPS },
                audio: aacOk && !pieces ? { codec: aCodec, numberOfChannels: 2, sampleRate: SR } : undefined,
            });
            // pieces: the sound in its own file (piece 0 only)
            const aTarget = pieces && withSound && aacOk ? new M4.ArrayBufferTarget() : null;
            const aMuxer = aTarget ? new M4.Muxer({ target: aTarget, fastStart: 'in-memory', audio: { codec: aCodec, numberOfChannels: 2, sampleRate: SR } }) : muxer;
            let fail = null;
            const venc = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => { fail = e; } });
            venc.configure(vCfg);
            if (aacOk && withSound) {
                const aenc = new AudioEncoder({ output: (chunk, meta) => aMuxer.addAudioChunk(chunk, meta), error: (e) => { fail = e; } });
                aenc.configure(aCfg);
                const L0 = mixed.getChannelData(0), R0 = mixed.getChannelData(1);
                const STEP = 4096;
                for (let i = 0; i < mixed.length; i += STEP) {
                    const n = Math.min(STEP, mixed.length - i);
                    const buf = new Float32Array(n * 2);
                    buf.set(L0.subarray(i, i + n), 0); buf.set(R0.subarray(i, i + n), n);
                    const ad = new AudioData({ format: 'f32-planar', sampleRate: SR, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((i / SR) * 1e6), data: buf });
                    aenc.encode(ad); ad.close();
                }
                await aenc.flush();
            }

            // ---- pictures ----
            const cv = document.createElement('canvas');
            cv.width = W; cv.height = H;
            const c2 = cv.getContext('2d');
            // opts.hud: 'game' or 'custom' (the visitor's own layout, js/replay/hud.js; one player only)
            const wantHud = opts.hud || (view.hud === 'custom' ? 'game' : view.hud);
            let hv = null;
            if (wantHud === 'custom' && !session.cmp) {
                try {
                    await loadHud();
                    await Promise.race([boardP, new Promise((r) => setTimeout(r, 3000))]);
                    hv = window.replayHud.video({ prep, map, session, bm, audioUrl, w: W, h: H, live: (t) => liveScore(t), board: () => board, pp: (t) => ppAt(t), hp: (t) => hpAt(t) });
                } catch (err) { console.warn('replay hud video', err); hv = null; }
            }
            const vview = { ...view, hud: hv ? 'custom' : wantHud === 'custom' ? 'game' : wantHud, bg, w: W, h: H, dpr: 1, hudInset: 0, bgDim: Number.isFinite(Number(view.bgDim)) ? Number(view.bgDim) : 0.75 }; // the visitor's own dim (it was held at 85% or more)
            // the map's background video (when it has one a browser plays, and it is on in ⚙). An H.264 mp4 is
            // decoded frame after frame (js/replay/mp4-frames.js) onto a canvas; anything else: one picture per
            // 1/30 s of song by seeking a copy of it (about four times slower); else the still
            let vbg = null, vbgAt = -1, vdec = null, vcv = null, vShown = null;
            if (video && prefs.bgVideo !== false) {
                try {
                    if (!window.replayMp4Frames) await new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = 'js/replay/mp4-frames.js'; sc.onload = res; sc.onerror = rej; document.head.appendChild(sc); });
                    vdec = await window.replayMp4Frames(await (await fetch(video.url)).arrayBuffer());
                } catch { vdec = null; }
                if (vdec) { vcv = document.createElement('canvas'); vcv.width = vdec.width; vcv.height = vdec.height; }
            }
            if (!vdec && video && prefs.bgVideo !== false) {
                vbg = document.createElement('video'); vbg.muted = true; vbg.preload = 'auto'; vbg.src = video.url;
                try {
                    await new Promise((res, rej) => { vbg.onloadeddata = res; vbg.onerror = rej; setTimeout(() => rej(new Error('video')), 8000); });
                    vbg.width = vbg.videoWidth; vbg.height = vbg.videoHeight;
                } catch { vbg = null; }
            }
            const bgAt = async (t) => {
                if (vdec) {
                    const vt = (t - video.offset) / 1000;
                    if (vt < 0 || vt >= vdec.duration) return bg;
                    const f = await vdec.frameAt(vt);
                    if (!f) return bg;
                    if (f !== vShown) { vShown = f; vcv.getContext('2d').drawImage(f, 0, 0, vcv.width, vcv.height); }
                    return vcv;
                }
                if (!vbg) return bg;
                const vt = (t - video.offset) / 1000;
                if (vt < 0 || !(vt < vbg.duration)) return bg;
                const want = Math.floor(vt * 30) / 30;
                if (want !== vbgAt) {
                    vbgAt = want;
                    await new Promise((res) => { const done = () => { clearTimeout(to); res(); }; const to = setTimeout(done, 3000); vbg.addEventListener('seeked', done, { once: true }); vbg.currentTime = want + 0.001; });
                }
                return vbg;
            };
            // the custom HUD's pictures: 30 a second (the Discord recorder asks for 15: half the work, owner 2026-12-12),
            // a few made ahead (the browser draws them side by side)
            const HUD_FPS = opts.hudFps === 15 ? 15 : 30, HUD_AHEAD = 6;
            const hudPics = new Map(); let hudNext = Math.floor((fromF / FPS) * HUD_FPS), lastHudPic = null;
            const hudLast = Math.floor(playSecs * HUD_FPS);
            const hudPic = (h) => {
                while (hudNext <= Math.min(h + HUD_AHEAD, hudLast)) {
                    const k = hudNext++;
                    // at most 4 s a picture: one that never finishes decoding stopped the whole recording (2026-12-12)
                    const p = Promise.race([hv.picture((k * 1000) / HUD_FPS, t0 + ((k * 1000) / HUD_FPS) * rate), new Promise((r) => setTimeout(() => r(null), 4000))]).catch(() => null);
                    hudPics.set(k, p);
                }
                for (const k of hudPics.keys()) if (k < h) hudPics.delete(k);
                return hudPics.get(h);
            };
            try { await introIcon.decode(); } catch { /* the drawn ring instead */ }
            // the flag needs the profile: wait a little for it, not forever
            await Promise.race([profileP, new Promise((r) => setTimeout(r, 4000))]);
            if (introFlag.src) { try { await introFlag.decode(); } catch { /* no flag */ } }
            if (session.cmp && !cmpFlagB.src) {
                try {
                    const r = await Promise.race([osuFetch(`u=${encodeURIComponent(session.cmp.replay.player)}&type=string&m=${replay.mode}`), new Promise((res) => setTimeout(() => res(null), 4000))]);
                    const u = Array.isArray(r) ? r[0] : null;
                    if (u && twemojiFlag(u.country)) { cmpFlagB.src = twemojiFlag(u.country); await cmpFlagB.decode(); }
                } catch { /* no flag */ }
            }
            const realCtx = ctx, realView = view;
            const mods = typeof decodeOsuMods === 'function' ? replayModList(replay.mods).filter((m) => m !== 'NM') : [];
            const head = `${map.metadata.Title || bm.title} [${map.metadata.Version || bm.version}]`;
            // the mod badges under the pp (the live player shows them as page elements,
            // which a recording doesn't see): the bot's hexagons, assets/discord-emoji/
            const modList = mods.filter((m) => !(m === 'DT' && mods.includes('NC')) && !(m === 'SD' && mods.includes('PF')));
            const modImgs = (await Promise.all(modList.map((m) => new Promise((res) => {
                const im = new Image();
                im.onload = () => res(im); im.onerror = () => res(null);
                im.src = `assets/discord-emoji/m_${m.toLowerCase()}.png`;
            })))).filter(Boolean);
            let st = lastStats;
            let thumb = null;
            try {
                for (let i = Math.max(0, fromF - WARM); i < toF; i++) {
                    if (opts.signal && opts.signal.aborted) throw new Error('aborted');
                    if (fail) throw fail;
                    const sec = i / FPS;
                    const warm = i < fromF; // drawn only to bring the moving parts up to date (a later piece)
                    vview.bg = sec < playSecs ? await bgAt(t0 + sec * 1000 * rate) : bg;
                    // the custom HUD's picture, waited for here, before the canvas is the video's: while it waits the live
                    // player may draw (its own paused frame went into a piece's first frame, 2026-12-12)
                    const hudNow = hv && !warm && sec < playSecs && !session.cmp ? await hudPic(Math.min(hudLast, Math.floor(sec * HUD_FPS))) : null;
                    // the drawing helpers use the player's own ctx / view: point them at the video's
                    ctx = c2; view = vview;
                    c2.setTransform(1, 0, 0, 1, 0, 0);
                    if (sec < playSecs && session.cmp) {
                        // two players: a layout per mode (drawCompareVideo)
                        const t = t0 + sec * 1000 * rate;
                        hudClock = () => sec * 1000;
                        drawCompareVideo(c2, vview, t);
                        const left = playSecs - sec;
                        if (left < 1) { c2.fillStyle = `rgba(0,0,0,${1 - left})`; c2.fillRect(0, 0, W, H); }
                        if (sec < INTRO_S) drawIntro(c2, vview, sec, INTRO_S);
                    } else if (sec >= playSecs && session.cmp) {
                        drawCompareRanking(Math.min(1, (sec - playSecs) / 0.6));
                        const inP = (sec - playSecs) / 0.6;
                        if (inP < 1) { c2.fillStyle = `rgba(0,0,0,${1 - inP})`; c2.fillRect(0, 0, W, H); }
                    } else if (sec < playSecs) {
                        const t = t0 + sec * 1000 * rate;
                        hudClock = () => sec * 1000;
                        vview.deferMeter = true;
                        st = M.draw(c2, vview, prep, t);
                        if (prefs.border !== false) drawFieldBorder(c2, vview);
                        if (vview.hud === 'game') drawGameHud(c2, vview, t, st);
                        else if (vview.hud === 'custom') drawPlayEvents(c2, vview, t, st);
                        if (hv && warm) {
                            vview.meterQueued = null;
                            hv.step(sec * 1000, t); // its motion only, no picture
                        } else if (hv) {
                            // the visitor's own layout over the play (it has its own board, combo, meter)
                            vview.meterQueued = null;
                            const pic = hudNow || lastHudPic; // a missing one: the one before
                            if (pic) { lastHudPic = pic; c2.drawImage(pic, 0, 0, W, H); }
                        } else {
                            if (prefs.board !== false) drawBoard(c2, vview, t, st);
                            if (vview.hud !== 'game' || replay.mode === 0) drawCombo(st, H, 'video');
                            if (window.replayHitMeter) window.replayHitMeter.flush(c2, vview);
                        }
                        if (vview.hud === 'info') drawSideCounts(st, 0, 0, W, H);
                        // top right: accuracy and pp; top left: the map, the player and mods
                        if (vview.hud === 'info') {
                            c2.save();
                            c2.shadowColor = 'rgba(0,0,0,0.8)'; c2.shadowBlur = 4; c2.fillStyle = '#fff';
                            c2.textAlign = 'right'; c2.textBaseline = 'top';
                            c2.font = `800 ${Math.round(H * 0.05)}px system-ui, sans-serif`;
                            c2.fillText(`${(st.acc * 100).toFixed(2)}%`, W - 14, 12);
                            const ppNow = ppAt(t);
                            c2.font = `700 ${Math.round(H * 0.032)}px system-ui, sans-serif`; c2.fillStyle = '#ffcf5a';
                            if (ppNow != null) c2.fillText(`${Math.round(ppNow).toLocaleString()}pp`, W - 14, 14 + H * 0.055);
                            if (modImgs.length) {
                                const ms = Math.round(H * 0.06), my = 18 + H * 0.055 + H * 0.04;
                                c2.shadowBlur = 0;
                                modImgs.forEach((im, k) => c2.drawImage(im, W - 14 - ms * (modImgs.length - k) - 4 * (modImgs.length - 1 - k), my, ms, ms));
                                c2.shadowBlur = 4;
                            }
                            c2.textAlign = 'left'; c2.fillStyle = '#fff';
                            c2.font = `800 ${Math.round(H * 0.028)}px system-ui, sans-serif`;
                            c2.fillText(head.length > 60 ? `${head.slice(0, 58)}…` : head, 14, 12);
                            c2.font = `700 ${Math.round(H * 0.024)}px system-ui, sans-serif`; c2.fillStyle = 'rgba(255,255,255,0.8)';
                            c2.fillText(`${replay.player}${mods.length ? `  +${mods.join('')}` : ''}`, 14, 14 + H * 0.034);
                            c2.restore();
                        }
                        // the play fades out over its last second
                        const left = playSecs - sec;
                        if (left < 1) { c2.fillStyle = `rgba(0,0,0,${1 - left})`; c2.fillRect(0, 0, W, H); }
                        if (sec < INTRO_S) drawIntro(c2, vview, sec, INTRO_S);
                    } else {
                        resultsData.pp = ppAt(prep.lastTime + 1);
                        if (vview.rankSkin) window.replayResults.drawResults(c2, vview, resultsData);
                        else { c2.fillStyle = '#000'; c2.fillRect(0, 0, W, H); }
                        const inP = (sec - playSecs) / 0.6;
                        if (inP < 1) { c2.fillStyle = `rgba(0,0,0,${1 - inP})`; c2.fillRect(0, 0, W, H); }
                    }
                    ctx = realCtx; view = realView;
                    if (warm) { if (i % 30 === 0) await yieldNow(); continue; }
                    // one frame of play (40% in, past the opening) as the link preview's picture
                    if (!thumb && sec >= INTRO_S + (playSecs - INTRO_S) * 0.4 && sec < playSecs) thumb = await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.85));
                    // a piece's own time starts at 0 (ffmpeg joins them), and on a key frame
                    const frame = new VideoFrame(cv, { timestamp: Math.round(((i - fromF) / FPS) * 1e6), duration: Math.round(1e6 / FPS) });
                    venc.encode(frame, { keyFrame: i === fromF || (i - fromF) % (FPS * 2) === 0 });
                    frame.close();
                    // wait for the encoder by its own event, and let the page breathe through a
                    // message port: timers in a background tab are slowed to once a second or less
                    while (venc.encodeQueueSize > 6) await new Promise((r) => venc.addEventListener('dequeue', r, { once: true }));
                    if (i % 30 === 0) { say(0.03 + 0.95 * ((i - fromF) / Math.max(1, toF - fromF))); await yieldNow(); }
                }
                await venc.flush();
            } finally { ctx = realCtx; view = realView; if (hv) hv.stop(); if (vbg) { vbg.removeAttribute('src'); vbg.load(); } if (vdec) vdec.close(); }
            if (fail) throw fail;
            muxer.finalize();
            if (aTarget) aMuxer.finalize();
            // the bot's video link shows the share link's picture (owner 2026-12-25); the frame stays for two players
            // (the card has room for one) and when the card can't be made
            if (thumb && opts.card && !session.cmp && !opts.edit) thumb = (await Promise.race([shareCard().catch(() => null), new Promise((r) => setTimeout(() => r(null), 20000))])) || thumb;
            say(1);
            const out = new Blob([target.buffer], { type: 'video/mp4' });
            out.thumb = thumb; // a JPEG of the play, for the Discord preview
            if (aTarget) out.audio = new Blob([aTarget.buffer], { type: 'audio/mp4' });
            out.plan = { parts: PARTS, part: PART, from: fromF, to: toF };
            hudClock = () => performance.now(); hudReset();
            return out;
        };
        window.replayRenderVideo = (o) => session.renderVideo({ card: true, ...o }); // the bot's recorders
        // what the Discord message says about the video (worker/replay-video.js)
        window.replayCurrentMeta = () => ({
            title: map.metadata.Title || bm.title, version: map.metadata.Version || bm.version, player: replay.player,
            mods: typeof decodeOsuMods === 'function' ? replayModList(replay.mods).filter((m) => m !== 'NM').join('') : '',
            mode: replay.mode, acc: accOf(record), skin: savedSkins[replay.mode] ? savedSkins[replay.mode].name : '',
            setId: Number(bm.beatmapset_id) || 0, // the cover on the video's link preview
            artist: map.metadata.Artist || bm.artist || '', stars: sr,
            playerB: session.cmp ? session.cmp.replay.player : '',
            accB: session.cmp ? M.acc(M.record(session.cmp.replay)) : null,
        });
        window.replayPause = () => { if (session.clock && session.clock.running()) session.clock.toggle(); };
    }

    function togglePlay() {
        if (!session || !session.audio) return;
        if (session.clock) { session.clock.toggle(); return; }
        const a = session.audio;
        if (a.paused) a.play().catch((e) => console.warn('play blocked', e));
        else a.pause();
    }
    function seekBy(ms) {
        if (!session || !session.audio) return;
        if (session.clock) { session.clock.seekTo(session.clock.now() + ms); return; }
        session.audio.currentTime = Math.max(0, session.audio.currentTime + ms / 1000);
    }
    window.toggleReplayPlay = togglePlay;

    // drop an .osr anywhere on the page
    document.addEventListener('dragover', (e) => {
        if (e.dataTransfer && [...(e.dataTransfer.items || [])].some((i) => i.kind === 'file')) e.preventDefault();
    });
    document.addEventListener('drop', (e) => {
        const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (f && /\.osr$/i.test(f.name) && !(root && !root.hidden)) { e.preventDefault(); loadReplayFile(f); }
    });
    // /?r={id}[&t=seconds]: a shared replay (worker/replay-share.js)
    const shared = /[?&]r=([0-9a-f]{24})\b/.exec(location.search);
    if (shared) {
        const t = Number((/[?&]t=(\d+)/.exec(location.search) || [])[1]) || 0;
        const go = async () => {
            try {
                const res = await fetch(`/r/${shared[1]}.osr`);
                if (!res.ok) throw new Error(res.status);
                startAt = t * 1000;
                await window.loadReplayFile(new File([await res.arrayBuffer()], `${shared[1]}.osr`));
            } catch (err) {
                console.warn('[replay] shared link', err);
                openReplayViewer();
            }
        };
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(go, 0));
        else setTimeout(go, 0);
    }
    // /?replay opens the replay page (the old link to the window keeps working)
    if (/[?&]replay\b/.test(location.search)) {
        const go = () => setTimeout(() => openReplayViewer(), 0);
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go);
        else go();
    }
})();
