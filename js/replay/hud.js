/* ===== Replay player: the visitor's own HUD layout (遊戲畫面 → 自訂) =====
   Parts drawn in the DOM (a shadow root over the player's canvas), driven by the replay's own
   clock, judgements and keys; an editor (left rail + drawer, right panel) to place, size, rotate
   and style them; layouts per mode in localStorage 'hd-layouts-v1-mode<N>'.
   The player calls replayHud.start(ctx) when 自訂 is chosen and replayHud.stop() when it is not. */
(() => {
    let current = null;
    // the site language's wording (js/replay/hud-strings.js, through replayText); {0}, {1}… are filled in
    const L = (zh, ...a) => { let t = window.replayText ? window.replayText(zh) : zh; a.forEach((v, i) => { t = t.split(`{${i}}`).join(v); }); return t; };
    // text from the replay file or the map (player name, title…) is the visitor's data: never raw HTML
    const hx = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    window.replayHud = {
        start(ctx) { if (current) current.stop(); current = run(ctx); return current; },
        // one of the designed looks ('直播風' = no theme), on the layout in use; true when it was applied
        look(name) { return !!(current && current.look && current.look(name)); },
        stop() { if (current) { current.stop(); current = null; } },
        get running() { return !!current; },
        // the page listing every part and style (also the editor's 📋 button)
        catalog(on = true) { if (current) current.catalog(on); },
        // a copy for the recorded video (player.js renderVideo): off the screen, at the video's size,
        // moved by the video's time instead of the clock; picture(videoMs, songMs) gives an Image of it
        video(ctx) {
            const host = document.createElement('div');
            host.style.cssText = `position:fixed;left:-40000px;top:0;width:${ctx.w}px;height:${ctx.h}px;overflow:hidden;pointer-events:none`;
            document.body.appendChild(host);
            let vms = 0, songT = 0;
            const clock = { now: () => songT, running: () => true, seekTo() {}, toggle() {} };
            const inst = run({ ...ctx, clock, stage: host, video: { ms: () => vms } });
            if (!inst) { host.remove(); return null; }
            return {
                async picture(ms, t) { vms = ms; songT = t; inst.step(); return inst.picture(ctx.w, ctx.h); },
                // moved on without a picture (a later piece of a split recording catching up, player.js renderVideo)
                step(ms, t) { vms = ms; songT = t; inst.step(); },
                stop() { inst.stop(); host.remove(); },
            };
        },
    };
    function run(ctx) {
    const { prep, map, clock, session } = ctx;
    if (!prep || !clock) return null;
    const VIDEO = !!ctx.video;
    // the time the moving extras follow (a spinning disc, waving text): the page's, or the video's
    const nowMs = () => (VIDEO ? ctx.video.ms() : performance.now());
    if (!VIDEO) { document.getElementById('hd-root')?.remove(); document.getElementById('hd-ed')?.remove(); }
    const view = session.view;

    const stage = ctx.stage || document.getElementById('rp-stage');
    const root = document.createElement('div');
    root.id = VIDEO ? 'hd-vroot' : 'hd-root';
    // the layout lives in a 16:9 box in the middle of the play area (the largest that fits), as the video and a
    // 16:9 full screen are: sizes (cqw) and places (%) are of the box, so a part keeps the same size and the same
    // distance from the play field (which is in the middle too) in the editor, any window, full screen and the video
    root.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;container-type:inline-size;z-index:5';
    const syncSw = () => {
        const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h || (w === syncSw.w && h === syncSw.h)) return;
        syncSw.w = w; syncSw.h = h;
        const bh = Math.min(h, (w * 9) / 16), bw = (bh * 16) / 9;
        Object.assign(root.style, { left: `${(w - bw) / 2}px`, top: `${(h - bh) / 2}px`, width: `${bw}px`, height: `${bh}px` });
        if (syncSw.ready) updateEdges();
    };
    syncSw();
    stage.appendChild(root);
    const sh = root.attachShadow({ mode: 'open' });

    // ---------- colours ----------
    function bgAccent() {
        try {
            const c = document.createElement('canvas'); c.width = 48; c.height = 27;
            const x = c.getContext('2d'); x.drawImage(document.getElementById('rp-canvas'), 0, 0, 48, 27);
            const d = x.getImageData(0, 0, 48, 27).data;
            let best = null, bs = 0;
            for (let i = 0; i < d.length; i += 4) {
                const px = (i / 4) % 48; if (px > 9 && px < 38) continue; // the sides: the play field has the skin's colours
                const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255;
                const mx = Math.max(r, g, b), mn = Math.min(r, g, b), s = mx ? (mx - mn) / mx : 0;
                const sc = s * s * mx;
                if (sc > bs) { bs = sc; best = [r, g, b]; }
            }
            if (!best || bs < 0.08) return null;
            const mx = Math.max(...best);
            return best.map((v) => Math.round(Math.min(1, (v / mx) * 0.75 + 0.25) * 255));
        } catch { return null; }
    }
    const hex2rgb = (h) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(h).trim()); if (!m) return null; const n = parseInt(m[1], 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
    const siteAccent = () => hex2rgb(getComputedStyle(document.documentElement).getPropertyValue('--accent')) || hex2rgb(getComputedStyle(document.documentElement).getPropertyValue('--pink')) || [244, 114, 182];
    const fromBg = bgAccent() || [244, 114, 182];

    // ---------- the catalogue ----------
    const PARTS = [
        { id: 'player', name: L('玩家卡'), styles: [['card', L('卡片')], ['name', L('只有名字')]] },
        { id: 'score', name: L('分數'), styles: [['odo', L('里程表滾動')], ['skin', L('皮膚字型')], ['mini', L('大字極簡')], ['card', L('分數＋PP 卡')]] },
        { id: 'acc', name: L('準確率與評級'), styles: [['slot', L('拉霸字母')], ['ring', L('圓環')], ['num', L('只有數字')]] },
        { id: 'combo', name: L('連擊'), styles: [['bounce', L('打擊時跳動')], ['skin', L('皮膚字型')], ['beat', L('跟拍子脈動')]] },
        { id: 'judg', name: L('判定數'), styles: [['bars', L('色條')], ['pills', L('橫排膠囊')], ['pie', L('圓餅圖')], ['skin', L('皮膚字型')]] },
        { id: 'he', name: L('打擊誤差'), styles: [['bar', L('橫條')], ['arc', L('弧形')], ['line', L('時間線')], ['ur', L('只有 UR')]] },
        { id: 'keys', name: L('按鍵'), styles: [['h', L('橫向軌跡')], ['v', L('直向軌跡')], ['caps', L('只有按鍵')], ['chart', L('每秒按鍵長條圖')]] },
        { id: 'lb', name: L('排行榜'), styles: [['cards', L('卡片滑動')], ['stable', L('stable 樣式')], ['near', L('前後一名＋分差')]] },
        { id: 'map', name: L('譜面與進度'), styles: [['card', L('卡片＋難度曲線')], ['pie', L('進度圓')], ['top', L('頂端細進度條')]] },
        { id: 'pp', name: L('即時 PP'), styles: [['card', L('卡片（含 FC 時）')], ['num', L('只有數字')]] },
        { id: 'hp', name: L('血條'), styles: [['skin', L('皮膚樣式')], ['line', L('細線')], ['ecg', L('心電圖')]] },
        { id: 'acccurve', name: L('準確率曲線'), styles: [['curve', L('曲線')]] },
        { id: 'pop', name: L('判定跳字'), styles: [['bounce', L('彈跳')], ['fade', L('上浮淡出')]] },
        { id: 'el', name: L('EARLY / LATE 大字'), styles: [['big', L('大字')]] },
        { id: 'tbpm', name: L('打擊 BPM'), styles: [['chart', L('折線圖')], ['num', L('數字')]] },
        { id: 'diff', name: L('分差'), styles: [['prev', L('對前一名')], ['first', L('對第一名')]] },
        { id: 'fc', name: L('FC 標示'), styles: [['big', L('大字（斷掉會碎）')], ['tag', L('小標籤')]] },
        { id: 'mile', name: L('combo 里程碑'), styles: [['center', L('每 100 combo 中央大字')]] },
        { id: 'mods', name: L('Mod 圖示'), styles: [['skin', L('皮膚圖')], ['text', L('文字膠囊')]] },
        { id: 'text', name: L('自訂文字'), styles: [['card', L('卡片')], ['plain', L('純文字')]] },
    ];
    // where each part sits (stage %), per preset when it differs
    const POS = {
        player: { l: 1.2, t: 2 }, pp: { l: 1.2, t: 12 }, lb: { l: 1.2, t: 22 }, diff: { l: 1.2, t: 50 }, acccurve: { l: 1.2, t: 57 },
        map: { l: 1.2, b: 2.4 }, acc: { r: 1.2, t: 2 }, judg: { r: 1.2, t: 13.5 }, keys: { r: 1.2, t: 35 }, tbpm: { r: 1.2, t: 53 },
        mods: { r: 1.2, t: 68 }, text: { r: 1.2, b: 2.4 }, score: { cx: 50, t: 1.4 }, hp: { cx: 50, t: 10.5 }, fc: { cx: 50, t: 15 },
        mile: { cx: 50, t: 38 }, pop: { cx: 50, b: 15 }, el: { cx: 50, b: 20 }, he: { cx: 50, b: 2 }, combo: { l: 24.5, b: 2.6 },
    };
    const PRESETS = {
        '直播風': { on: { player: 'card', score: 'odo', acc: 'slot', combo: 'bounce', judg: 'bars', he: 'bar', keys: 'h', lb: 'cards', map: 'card', pp: 'card', hp: 'line', fc: 'tag', mile: 'center' }, pos: { lb: { l: 1.2, t: 24.5 } } },
        '遊戲畫面': { on: { score: 'skin', acc: 'num', combo: 'skin', hp: 'skin', he: 'bar', keys: 'caps', lb: 'stable', map: 'pie', mods: 'skin' },
            pos: { score: { r: 1.2, t: 1 }, acc: { r: 1.2, t: 9 }, hp: { l: 1, t: 1 }, map: { r: 12, t: 9.5 }, keys: { r: .6, t: 42 }, combo: { l: 1.2, b: 1.5 }, mods: { r: 1.2, t: 17 }, lb: { l: 1.2, t: 30 } } },
        '資訊模式': { on: { map: 'card', score: 'mini', acc: 'ring', judg: 'pills', pp: 'card', keys: 'chart', hp: 'line', he: 'bar', lb: 'stable', combo: 'bounce', acccurve: 'curve' },
            pos: { map: { l: 1.2, t: 2 }, pp: { r: 1.2, t: 30 }, lb: { l: 1.2, t: 30 }, acccurve: { l: 1.2, b: 2.4 }, judg: { r: 1.2, t: 18 }, keys: { r: 1.2, t: 47 } } },
        '極簡': { on: { score: 'mini', acc: 'num', combo: 'beat', he: 'ur', map: 'top' } },
        '比賽風': { on: { player: 'card', score: 'odo', diff: 'first', lb: 'near', acc: 'ring', map: 'top', pop: 'bounce', el: 'big', fc: 'tag', tbpm: 'chart', keys: 'v', hp: 'ecg' },
            pos: { diff: { l: 1.2, t: 12 }, lb: { l: 1.2, t: 21 }, keys: { r: 1.2, t: 22 }, tbpm: { r: 1.2, t: 58 }, fc: { cx: 50, t: 17 }, el: { cx: 50, b: 23 } } },
    };
    const TAIKO_BELOW = { keys: 54, lb: 54, diff: 54, judg: 54, tbpm: 72 };
    const MANIA_TOP = { score: 0, pp: 0, hp: 8, fc: 9 };
    let uidN = Math.floor(Math.random() * 1e6);
    const uidGen = () => 'u' + (uidN++).toString(36);
    const presetItems = (name) => {
        const pre = PRESETS[name] || PRESETS['直播風']; let z = 0;
        return Object.entries(pre.on).map(([id, style]) => {
            if (id === 'map' && style === 'top') return { uid: uidGen(), id, style, x: 0, y: 0, ax: 0, ay: 0, scale: 1, rot: 0, fx: false, fy: false, op: 1, z: z++ };
            let p = (pre.pos && pre.pos[id]) || POS[id] || { cx: 50, t: 50 };
            // mania: the stage runs down the middle; the top-centre parts go to the top of the right column (stable's score corner)
            if ((session.replay.mode | 0) === 3 && p.cx != null && p.t != null && MANIA_TOP[id] != null) p = { r: 1.2, t: MANIA_TOP[id] };
            // taiko: the drum lane runs across the screen at about 30-52 %; parts there move below it
            if ((session.replay.mode | 0) === 1 && p.t != null && p.t >= 18 && p.t < 53) p = { ...p, t: TAIKO_BELOW[id] ?? 54 };
            const ax = p.cx != null ? .5 : p.r != null ? 1 : 0, ay = p.b != null ? 1 : 0;
            const x = p.cx != null ? p.cx : p.r != null ? 100 - p.r : p.l, y = p.b != null ? 100 - p.b : p.t;
            return { uid: uidGen(), id, style, x, y, ax, ay, scale: 1, rot: 0, fx: false, fy: false, op: 1, z: z++ };
        });
    };
    const LOOK = () => ({ accent: 'bg', custom: '#f472b6', pulse: 'normal', numbers: 'roll', base: 'glass', font: 'sans', theme: 'none' });
    const LS = 'hd-layouts-v1-mode' + (session.replay.mode | 0);
    let store;
    try { store = JSON.parse(localStorage.getItem(LS)); } catch { store = null; }
    const freshStore = !store || !Array.isArray(store.layouts) || !store.layouts.length;
    if (freshStore) store = { cur: 0, layouts: [{ name: L('我的版面 1'), ...LOOK(), items: presetItems('直播風') }] }; // the preset's key (its shown name is translated)
    if (freshStore) store.uh = 1;
    else if (!store.uh) {
        // a part's size was 1/100 of the play area's WIDTH, now of 16:9 at its HEIGHT: scale by the ratio
        // (the video copy goes by the page's own play area, where the layout was made)
        const ref = VIDEO ? document.getElementById('rp-stage') || stage : stage;
        const sw = ref.clientWidth, shh = ref.clientHeight, f = sw && shh ? sw / shh / (16 / 9) : 1;
        if (Math.abs(f - 1) > .01 && f > .5 && f < 2) for (const lay of store.layouts) for (const it of lay.items || []) it.scale = Math.max(.25, Math.min(4, (it.scale || 1) * f));
        store.uh = 1; try { localStorage.setItem(LS, JSON.stringify(store)); } catch { /* next time */ }
    }
    // the designed looks lost their boxes (owner 2026-12-27): once, for the layouts that already use one; 卡片底 brings them back
    if (!store.nb) {
        for (const lay of store.layouts) if (lay.theme && lay.theme !== 'none') lay.base = 'none';
        store.nb = 1; try { localStorage.setItem(LS, JSON.stringify(store)); } catch { /* next time */ }
    }
    let state = store.layouts[store.cur] || store.layouts[0];
    /* osu!mania: one layout serves 1K to 18K, but the stage and the 按鍵 part are far wider at 10K than at 4K. So that
       part keeps a size and place per key count (owner 2026-12-27). it.kc = { b: [size, x, y] as laid out, u: { K: [...] }
       set by hand at K keys, a: a preset's own settling at one key count, v: what this replay started from }; it.scale / x / y always hold this replay's own values.
       Never set by hand at K: as at the most keys below K that was (what is set at 10K leaves 4K alone), else b; then fitKeys makes it fit beside the stage. */
    let KEYS_K = 0; // set below, once the replay's keys are known; 0 in the other modes
    const KC_S = Math.random().toString(36).slice(2, 8); // this time the replay is open
    const sameKc = (a, b) => a && b && a.every((n, i) => Math.abs(n - b[i]) < .005);
    const kcNow = (it) => [it.scale, it.x, it.y];
    function kcOpen(it) {
        const c = it.kc || (it.kc = { b: kcNow(it), u: {} });
        if (c.s === KC_S && c.k === KEYS_K) return; // open already (an undo, a remount)
        if (c.v && !sameKc(c.v, kcNow(it))) c.u[c.k] = kcNow(it);
        const near = Math.max(0, ...Object.keys(c.u).map(Number).filter((n) => n <= KEYS_K));
        [it.scale, it.x, it.y] = near ? c.u[near] : c.a && c.a[0] === KEYS_K ? c.a.slice(1) : c.b;
        c.k = KEYS_K; c.s = KC_S; c.v = kcNow(it);
    }
    // moved or resized by hand since: this key count's own from now on
    const kcKeep = (it) => { const c = it.kc; if (c && c.k === KEYS_K && c.v && !sameKc(c.v, kcNow(it))) { c.u[KEYS_K] = kcNow(it); c.v = kcNow(it); } };
    const save = () => { if (KEYS_K) for (const it of state.items) if (it.id === 'keys') kcKeep(it); try { localStorage.setItem(LS, JSON.stringify(store)); } catch {} };
    const undo = [];
    const snap = () => { undo.push(JSON.stringify(state)); if (undo.length > 60) undo.shift(); };

    // ---------- styles ----------
    let css = `
    :host { color: #f4f5fb; --p: 0; --k: 0; --pw: 1; font-family: var(--font); }
    :host * { box-sizing: border-box; }
    .w { position: absolute; width: max-content; opacity: var(--op, 1); transition: opacity .6s, translate .8s cubic-bezier(.2,.9,.25,1); }
    .w, .tw { --cc: var(--acc); }
    :host(.intro) .w, :host(.outro) .w { opacity: 0 !important; translate: 0 1.2cqw; }
    :host(.outro) .w { transition: opacity .45s, translate .5s cubic-bezier(.5,0,.75,0); }
    :host(.brk) .w.side { opacity: calc(var(--op, 1) * .35); }
    :host(.editing) .w { opacity: var(--op, 1) !important; translate: none !important; transition: none !important; pointer-events: auto; cursor: move; }
    :host(.editing) .w:hover { outline: 1px dashed rgba(255,255,255,.6); outline-offset: 2px; }
    #parts { position: absolute; inset: 0; }
    /* editing: what lies outside the 16:9 box (a window wider than the video) is dimmed */
    :host(.editing) #catch { position: absolute; inset: 0; pointer-events: auto; box-shadow: 0 0 0 100vmax rgba(0,0,0,.5); outline: 1px dashed rgba(255,255,255,.35); }
    .card { background: var(--cardbg); border: var(--cardline); border-radius: .8cqw; backdrop-filter: var(--blur); box-shadow: var(--cardshadow); }
    .card::after { content: ""; position: absolute; inset: -1px; border-radius: inherit; pointer-events: none;
        border: 1px solid var(--acc); box-shadow: 0 0 1.4cqw rgba(var(--acc-a), .55), inset 0 0 .8cqw rgba(var(--acc-a), .18);
        opacity: calc(var(--p) * var(--pw) * (.3 + var(--k) * .7)); }
    .lbl { font-size: .58cqw; letter-spacing: .14cqw; text-transform: uppercase; color: rgba(255,255,255,.55); font-weight: 700; }
    .tn { font-variant-numeric: tabular-nums; }
    .dim { color: rgba(255,255,255,.55); }
    canvas.skin { display: block; }
    .odo { display: inline-flex; line-height: 1; height: 1em; overflow: hidden; }
    .odo .col { width: .6em; height: 1em; overflow: hidden; }
    .odo .col.gap { margin-left: .18em; }
    .odo .strip { display: flex; flex-direction: column; transition: transform var(--roll) cubic-bezier(.15,.85,.25,1.08); }
    .odo .strip span { height: 1em; display: block; text-align: center; }
    .beats { display: flex; gap: .35cqw; justify-content: center; margin-top: .45cqw; }
    .beats i { width: .55cqw; height: .55cqw; border-radius: 50%; background: rgba(255,255,255,.18); transition: background .08s, transform .08s; }
    .beats i.on { background: var(--acc); transform: scale(1.35); box-shadow: 0 0 .7cqw var(--acc); }
    .beats i.on.down { background: #fff; }
    .rank { height: 3.6cqw; width: max-content; min-width: 3.4cqw; overflow: hidden; flex: none; } /* SS in a wide font (蒸氣波) was cut */
    .rank .strip { transition: transform .7s cubic-bezier(.3,1.5,.45,1); }
    .rank .strip span { display: block; height: 3.6cqw; line-height: 3.6cqw; text-align: center; font-size: 3.3cqw; font-weight: 900; -webkit-background-clip: text; background-clip: text; color: transparent; }
    .jr { display: flex; align-items: center; justify-content: space-between; gap: 1.4cqw; padding: .28cqw .5cqw .28cqw .7cqw; min-width: 8.6cqw;
        border-radius: .5cqw; background: rgba(8,9,16,.55); border-left: .3cqw solid var(--c); position: relative; overflow: hidden; }
    .jr::before, .pill::before { content: ""; position: absolute; inset: 0; background: var(--c); opacity: var(--f, 0); }
    .jr span, .pill span { font-size: .68cqw; font-weight: 800; color: var(--c); position: relative; }
    .jr b, .pill b { font-size: 1.15cqw; position: relative; display: inline-block; transform: scale(var(--s, 1)); }
    .pills { display: flex; gap: .35cqw; }
    .pill { position: relative; overflow: hidden; display: grid; justify-items: center; padding: .25cqw .8cqw; border-radius: 2cqw; background: rgba(8,9,16,.55); border: 1px solid var(--c); min-width: 4cqw; }
    .kr { display: flex; align-items: center; gap: .5cqw; }
    .trail { position: relative; width: 12cqw; height: 2.3cqw; overflow: hidden; border-radius: .45cqw; background: linear-gradient(90deg, transparent, rgba(0,0,0,.35));
        -webkit-mask-image: linear-gradient(90deg, transparent, #000 35%); }
    .trail i { position: absolute; top: .32cqw; bottom: .32cqw; border-radius: .25cqw; background: var(--kc); }
    .vtrail { position: relative; width: 2.4cqw; height: 11cqw; overflow: hidden; border-radius: .45cqw; background: linear-gradient(0deg, rgba(0,0,0,.35), transparent);
        -webkit-mask-image: linear-gradient(0deg, #000 65%, transparent); }
    .vtrail i { position: absolute; left: .3cqw; right: .3cqw; border-radius: .25cqw; background: var(--kc); }
    .key { width: 3.5cqw; height: 2.3cqw; border-radius: .5cqw; border: 1px solid rgba(255,255,255,.3); background: rgba(0,0,0,.5);
        display: grid; place-items: center; text-align: center; line-height: 1.05; transition: background .06s, box-shadow .25s, transform .12s; }
    .key b { font-size: .9cqw; display: block; } .key small { font-size: .55cqw; color: rgba(255,255,255,.55); display: block; }
    .key.down { background: var(--kc); border-color: var(--kc); color: #14101c; box-shadow: 0 0 1.1cqw var(--kc); transform: scale(.94); }
    .key.down small { color: rgba(20,16,28,.7); }
    .lr { position: absolute; left: 0; right: 0; height: 2.25cqw; display: grid; grid-template-columns: 2.4cqw 1fr auto; align-items: center; gap: .4cqw;
        padding: 0 .6cqw; border-radius: .5cqw; background: rgba(8,9,16,.55); font-size: .76cqw; transition: transform .55s cubic-bezier(.2,.9,.3,1.15), opacity .4s; }
    .lr .pos { font-size: .68cqw; color: rgba(255,255,255,.5); font-weight: 800; }
    .lr .nm { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .lr .sc { font-size: .68cqw; color: rgba(255,255,255,.55); }
    .lr.me { background: linear-gradient(90deg, rgba(var(--acc-a), .6), rgba(var(--acc-a), .12)); z-index: 2; }
    .lr.me .pos, .lr.me .sc { color: #fff; }
    .stb .lr { border-radius: 0; background: linear-gradient(90deg, rgba(0,0,0,.55), rgba(0,0,0,0)); grid-template-columns: 1fr; height: 2.6cqw; padding: .15cqw .6cqw; align-content: center; gap: 0; }
    .stb .lr .pos { position: absolute; right: .5cqw; top: .2cqw; font-size: 1.4cqw; font-weight: 300; opacity: .35; }
    .stb .lr .sc { font-size: .66cqw; }
    .stb .lr.me { background: linear-gradient(90deg, rgba(255,255,255,.28), rgba(255,255,255,0)); }
    .pass { animation: hdpass .7s ease-out; }
    @keyframes hdpass { 0% { box-shadow: 0 0 0 0 rgba(var(--acc-a), .9); filter: brightness(2); } 100% { box-shadow: 0 0 0 1.4cqw rgba(var(--acc-a), 0); filter: none; } }
    .mapc { width: 22cqw; overflow: hidden; }
    .mapc .cov { height: 3.5cqw; background-size: cover; background-position: center 35%; position: relative; }
    .mapc .cov::after { content: ""; position: absolute; inset: 0; background: linear-gradient(90deg, rgba(10,11,18,.92), rgba(10,11,18,.25)); }
    .mapc .t { position: absolute; left: .8cqw; right: .8cqw; bottom: .45cqw; z-index: 1; overflow: hidden; white-space: nowrap; }
    .mapc .t b { font-size: 1.02cqw; display: inline-block; }
    .mapc .t b.mq { animation: hdmq 9s linear infinite; padding-right: 3cqw; }
    @keyframes hdmq { 0%, 15% { transform: translateX(0); } 85%, 100% { transform: translateX(calc(-100% + 18cqw)); } }
    .mapc .t span { display: block; font-size: .68cqw; color: rgba(255,255,255,.75); }
    .mapc .row { display: flex; gap: .55cqw; padding: .45cqw .8cqw 0; font-size: .7cqw; color: rgba(255,255,255,.55); }
    .mapc .row b { color: #fff; }
    .mapc .bpm b { display: inline-block; transform: scale(calc(1 + var(--p) * var(--pw) * .12)); }
    .mapc svg { display: block; width: 100%; height: 3.3cqw; margin-top: .25cqw; }
    .mapc .time { display: flex; justify-content: space-between; font-size: .6cqw; color: rgba(255,255,255,.5); padding: 0 .8cqw .4cqw; }
    .topbar { position: absolute; left: 0; right: 0; top: 0; height: .35cqw; background: rgba(255,255,255,.08); }
    .topbar i { position: absolute; left: 0; top: 0; bottom: 0; background: linear-gradient(90deg, rgba(var(--acc-a), .4), var(--acc)); box-shadow: 0 0 calc(.3cqw + var(--p) * var(--pw) * 1cqw) var(--acc); }
    .heb { position: relative; width: 21cqw; height: 1.5cqw; }
    .heb .z { position: absolute; top: .6cqw; height: .3cqw; border-radius: .2cqw; }
    .heb .tk { position: absolute; top: .12cqw; width: .15cqw; height: 1.26cqw; border-radius: .1cqw; }
    .heb .mid { position: absolute; left: 50%; top: 0; width: .16cqw; height: 1.5cqw; background: #fff; margin-left: -.08cqw; }
    .heb .avg { position: absolute; top: -.75cqw; border: .4cqw solid transparent; border-top-color: var(--acc); margin-left: -.4cqw; }
    .ur { font-size: .7cqw; color: rgba(255,255,255,.55); margin-bottom: .25cqw; text-align: center; }
    .ur b { font-size: 1.15cqw; color: #fff; }
    .cn { font-size: 3.2cqw; font-weight: 300; line-height: 1; display: inline-block; transform-origin: left bottom; }
    .cn small { font-size: 1.3cqw; color: rgba(255,255,255,.55); }
    .tag { font-size: .7cqw; font-weight: 800; padding: .15cqw .6cqw; border-radius: 1cqw; background: linear-gradient(90deg, #86efac, #5eead4); color: #052e16; white-space: nowrap; }
    .tag.broke { background: rgba(248,113,113,.18); color: #fca5a5; border: 1px solid rgba(248,113,113,.5); }
    .fcbig { font-size: 2.2cqw; font-weight: 900; letter-spacing: .25cqw; white-space: nowrap; }
    .fcbig span { display: inline-block; background: linear-gradient(180deg, #a7f3d0, #5eead4 60%, #93c5fd); -webkit-background-clip: text; background-clip: text; color: transparent;
        filter: drop-shadow(0 0 calc(.3cqw + var(--p) * var(--pw) * .9cqw) rgba(94,234,212,.7)); }
    .mile { font-size: 7cqw; font-weight: 900; color: transparent; -webkit-text-stroke: .14cqw var(--acc); filter: drop-shadow(0 0 1.2cqw rgba(var(--acc-a), .8)); white-space: nowrap; }
    .popz { position: relative; width: 16cqw; height: 4cqw; }
    .pp1 { position: absolute; left: 50%; top: 50%; font-weight: 900; white-space: nowrap; }
    .elbig { font-size: 2.2cqw; font-weight: 900; letter-spacing: .3cqw; opacity: 0; }
    .chip { display: inline-block; padding: .15cqw .55cqw; border-radius: 1cqw; background: rgba(0,0,0,.5); border: 1px solid rgba(255,255,255,.18); font-weight: 800; font-size: .8cqw; margin-left: .3cqw; }
    .panel { position: fixed; left: 10px; top: 10px; bottom: 10px; width: 300px; pointer-events: auto; background: rgba(16,17,27,.96); border: 1px solid #333852; border-radius: 12px;
        font: 13px "Segoe UI", system-ui, "Microsoft JhengHei", sans-serif; color: #e8e9f2; display: flex; flex-direction: column; z-index: 20; box-shadow: 0 10px 40px rgba(0,0,0,.5); }
    .panel.closed { bottom: auto; width: auto; }
    .panel.closed .pb { display: none; }
    .panel h3 { margin: 0; padding: 10px 12px; font-size: 14px; display: flex; align-items: center; gap: 8px; border-bottom: 1px solid #2b2f45; }
    .panel h3 button { margin-left: auto; }
    .pb { overflow: auto; padding: 8px 12px 14px; display: grid; gap: 8px; }
    .pb h4 { margin: 6px 0 0; font-size: 12px; color: #9aa0b8; font-weight: 600; }
    .pr { display: grid; grid-template-columns: 1fr 140px; gap: 6px; align-items: center; }
    .pr label { display: flex; gap: 6px; align-items: center; cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .panel select, .panel input[type=text] { width: 100%; background: #20233a; color: #e8e9f2; border: 1px solid #3a3e55; border-radius: 6px; padding: 3px 5px; font: inherit; font-size: 12px; }
    .panel select:disabled { opacity: .35; }
    .panel button { background: #20233a; color: #e8e9f2; border: 1px solid #3a3e55; border-radius: 6px; padding: 4px 8px; font: inherit; font-size: 12px; cursor: pointer; }
    .panel button.on { background: #f472b6; border-color: #f472b6; color: #1a1020; font-weight: 700; }
    .presets { display: flex; flex-wrap: wrap; gap: 5px; }
    .seg { display: flex; flex-wrap: wrap; gap: 4px; }
    .note { color: #8a90a8; font-size: 11.5px; line-height: 1.45; }
    `;

    // ---------- every mode's replay in one shape ----------
    // std keeps its own fields; taiko, mania and catch are turned into the same events, windows, keys
    const MODE = session.replay.mode | 0;
    const P = (() => {
        const p = prep, o = { mode: MODE };
        const kiaiList = (p.kiai || (map.timing || []).map((x) => ({ time: x.time, kiai: !!x.kiai }))).slice().sort((a, b) => a.time - b.time);
        o.kiaiAt = p.kiaiAt || ((t) => { let k = false; for (const x of kiaiList) { if (x.time > t) break; k = x.kiai; } return k; });
        o.kiaiList = kiaiList;
        if (MODE === 0) {
            o.ev = p.events; o.objs = p.objs || []; o.w = p.windows || { 300: 50, 100: 100, 50: 150 };
            o.offs = (p.hitOffsets || []).slice().sort((a, b) => a.t - b.t);
            o.keyList = p.keyList || ['K1', 'K2']; o.keyPress = p.keyPress || {};
            o.downAt = (t) => p.keyDown(p.posAt(t).keys);
            o.JK = ['300', '100', '50', 'MISS']; o.JL = {}; o.K3 = ['100', '50', 'MISS'];
            return o;
        }
        let src, jt, label, norm;
        if (MODE === 1) {
            src = p.events.filter((e) => e.result); jt = (e) => e.jt ?? e.time; label = (e) => e.result;
            norm = (c) => ({ 300: c[300] || 0, 100: c[100] || 0, 50: 0, MISS: c.MISS || 0 });
            o.w = { 300: p.windows.great, 100: p.windows.ok, 50: p.windows.miss };
            o.JK = ['300', '100', 'MISS']; o.JL = { 300: 'GREAT', 100: 'OK' }; o.K3 = ['100', 'MISS'];
            o.objs = (p.notes || p.hits).map((n) => ({ time: n.time, kat: n.kat, big: n.big })).sort((a, b) => a.time - b.time);
            const names = { 1: L('左咔'), 2: L('左咚'), 4: L('右咚'), 8: L('右咔') };
            o.keyPress = {}; for (const pr of p.presses) { const k = names[pr.bit] || `K${pr.bit}`; (o.keyPress[k] = o.keyPress[k] || []).push(pr.t); }
            o.keyList = [L('左咔'), L('左咚'), L('右咚'), L('右咔')].filter((k) => o.keyPress[k]);
            o.held = Object.fromEntries(o.keyList.map((k) => [k, o.keyPress[k].map((t) => ({ s: t, e: t + 70 }))]));
        } else if (MODE === 3) {
            src = (p.events || p.notes).filter((e) => e.judge); jt = (e) => e.judgedAt ?? e.time; label = (e) => e.judge;
            norm = (c) => ({ 300: (c.MAX || 0) + (c[300] || 0), 100: (c[200] || 0) + (c[100] || 0), 50: c[50] || 0, MISS: c.MISS || 0 });
            o.w = { 300: p.w[300], 100: p.w[100], 50: p.w[50] };
            o.JK = ['MAX', '300', '200', '100', '50', 'MISS']; o.JL = {}; o.K3 = ['200', '100', '50', 'MISS'];
            o.objs = p.notes.map((n) => ({ time: n.time, col: n.col, end: n.end })).sort((a, b) => a.time - b.time);
            o.keyList = p.presses.map((_, c) => `K${c + 1}`); o.keyPress = {}; o.held = {};
            p.presses.forEach((ts, c) => { const k = `K${c + 1}`; o.keyPress[k] = ts.slice(); o.held[k] = ts.map((t, i) => ({ s: t, e: (p.releases[c] || [])[i] ?? t + 60 })); });
        } else {
            src = p.notes.filter((e) => e.kind !== 'banana'); jt = (e) => e.time;
            label = (e) => (e.caught ? ({ fruit: 'FRUIT', drop: 'DROP', droplet: 'DROP', tiny: 'TINY' }[e.kind] || 'FRUIT') : e.kind === 'tiny' ? 'TINYMISS' : 'MISS');
            norm = (c) => ({ 300: (c.FRUIT || 0) + (c.DROP || 0), 100: 0, 50: c.TINY || 0, MISS: c.MISS || 0 });
            o.w = { 300: 50, 100: 100, 50: 150 };
            o.JK = ['FRUIT', 'DROP', 'TINY', 'TINYMISS', 'MISS']; o.JL = { FRUIT: 'Fruit', DROP: 'Drop', TINY: 'Droplet', TINYMISS: 'Droplet ×', MISS: 'Miss' }; o.K3 = ['TINYMISS', 'MISS'];
            o.objs = p.notes.filter((n) => n.kind !== 'banana').map((n) => ({ time: n.time, kind: n.kind, x: n.x }));
            o.keyList = []; o.keyPress = {}; o.held = {};
        }
        const gen = { MAX: '300', 300: '300', 200: '100', 100: '100', 50: '50', MISS: 'MISS', FRUIT: '300', DROP: '300', TINY: '50', TINYMISS: '50' };
        o.ev = src.map((e) => { const lb = label(e); return { jt: jt(e), count: true, result: gen[lb] || lb, label: lb, comboAfter: e.comboAfter, bestAfter: e.bestAfter, accAfter: e.accAfter, countsAfter: norm(e.countsAfter || {}), raw: e.countsAfter || {}, urAfter: e.urAfter || 0, src: e }; }).sort((a, b) => a.jt - b.jt);
        o.offs = (p.meterHits || []).map((h) => ({ t: h.t, off: h.off, r: Math.abs(h.off) <= o.w[300] ? '300' : Math.abs(h.off) <= o.w[100] ? '100' : '50' })).sort((a, b) => a.t - b.t);
        o.downAt = (t) => { const d = {}; for (const k of o.keyList) d[k] = o.held[k].some((h) => h.s <= t && h.e > t); return d; };
        return o;
    })();
    const JK = P.JK, K3 = P.K3, jlab = (k) => P.JL[k] || k;
    const RAW0 = Object.fromEntries(JK.map((k) => [k, 0])); // before the first judgement: every count 0 (not empty)
    const JCOL = (k) => ({ 300: '#7dd3fc', 100: '#86efac', 50: '#fcd34d', MISS: '#f87171', MAX: '#e0f2fe', 200: '#bef264', FRUIT: '#7dd3fc', DROP: '#86efac', TINY: '#fcd34d', TINYMISS: '#fb923c' }[k] || '#fff');

    // ---------- shared data ----------
    const meta = map.metadata || {};
    const ev = P.ev;
    const evAt = (t) => { let lo = 0, hi = ev.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (ev[m].jt <= t) { r = m; lo = m + 1; } else hi = m - 1; } return r; };
    const objs = P.objs;
    const t0 = objs.length ? objs[0].time : 0, t1 = prep.lastTime || (objs.length ? objs[objs.length - 1].time : 1);
    const rate = prep.rate || 1;
    const fmt = (ms) => { const s = Math.max(0, Math.floor(ms / 1000 / rate)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
    const tps = (map.timing || []).filter((x) => x.uninherited);
    const tpAt = (t) => { let b = tps[0]; for (const x of tps) { if (x.time > t) break; b = x; } return b; };
    const player = session.replay.player || '';
    const ava = document.getElementById('rp-avatar'), flag = document.getElementById('rp-flag');
    const whoStats = ((document.getElementById('rp-who-stats') || {}).textContent || '').trim();
    const modsText = ((document.querySelector('.rp-ic-mods') || {}).textContent || '').trim();
    const modImgs = [...document.querySelectorAll('#rp-hud-top img')].map((i) => i.src).filter(Boolean);
    let coverVar = document.querySelector('.rp-ic-cover') ? getComputedStyle(document.querySelector('.rp-ic-cover')).getPropertyValue('--cover') : 'none';
    const w = P.w;
    const span = w[50] * 1.05;
    const offs = P.offs;
    const board = ((ctx.board && ctx.board()) || []).map((b, k) => ({ key: 'b' + k, name: b.name, score: b.score })).sort((a, b) => b.score - a.score);
    const counted = ev.filter((e) => e.count);
    // health: our own simple model (hits give, misses take, slow drain outside breaks)
    const hpPts = [];
    {
        let hp = 1, last = t0 - 2000;
        const brk = (t) => (map.breaks || []).some((b) => t > b.start && t < b.end);
        for (const e of ev) {
            if (!brk(e.jt)) hp -= ((e.jt - last) / 1000) * 0.012;
            last = e.jt;
            if (e.count) hp += e.result === '300' ? 0.045 : e.result === '100' ? 0.02 : e.result === '50' ? -0.005 : -0.12;
            else if (e.part === 'tick' || e.part === 'end') hp += e.hit === false ? -0.04 : 0.008;
            else if (e.combo === 'break') hp -= 0.05;
            hp = Math.max(0, Math.min(1, hp));
            hpPts.push({ t: e.jt, hp });
        }
    }
    // the game's own health line when the player gives it (the replay's life bar from the game, else its mode's rules:
    // taiko starts empty and fills): the same as 遊戲畫面. Our simple model below only without it
    const ownHp = typeof ctx.hp === 'function' ? ctx.hp : null;
    const hpAt = (t) => { if (ownHp) return Math.max(0, Math.min(1, ownHp(t))); let lo = 0, hi = hpPts.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (hpPts[m].t <= t) { r = m; lo = m + 1; } else hi = m - 1; } return r < 0 ? 1 : Math.max(0, hpPts[r].hp - ((t - hpPts[r].t) / 1000) * 0.012); };
    // keys held, sampled from the replay
    if (MODE === 3) KEYS_K = P.keyList.length;
    const keyNames = P.keyList.filter((k) => (P.keyPress[k] || []).length > 0).slice(0, MODE === 3 ? 10 : 4);
    const held = {}; for (const k of keyNames) held[k] = P.held ? P.held[k] : [];
    if (!P.held) { let was = {}; for (let t = t0 - 2000; t <= t1 + 1000; t += 4) { const d = P.downAt(t); for (const k of keyNames) { if (d[k] && !was[k]) held[k].push({ s: t, e: Infinity }); if (!d[k] && was[k]) held[k][held[k].length - 1].e = t; } was = d; } }
    const allPress = keyNames.flatMap((k) => P.keyPress[k]).sort((a, b) => a - b);
    // tapping speed (as quarter notes) and the map's own speed, per press / object
    const tapBpm = []; for (let i = 4; i < allPress.length; i++) { const iv = (allPress[i] - allPress[i - 4]) / 4; if (iv > 0 && iv < 600) tapBpm.push({ t: allPress[i], v: (15000 / iv) * rate }); }
    const mapBpm = []; for (let i = 1; i < objs.length; i++) { const iv = objs[i].time - objs[i - 1].time; if (iv > 0 && iv < 600) mapBpm.push({ t: objs[i].time, v: (15000 / iv) * rate }); }
    // difficulty curve: objects per moment, smoothed
    const curveVals = (() => { const N = 100, b = new Array(N).fill(0); for (const o of objs) b[Math.min(N - 1, Math.max(0, Math.floor(((o.time - t0) / (t1 - t0)) * N)))]++; const sm = b.map((_, i) => (b[i - 2] || 0) * .1 + (b[i - 1] || 0) * .2 + b[i] * .4 + (b[i + 1] || 0) * .2 + (b[i + 2] || 0) * .1); const mx = Math.max(...sm, 1); return sm.map((v) => v / mx); })();
    const BRKS = (map.breaks || []).filter((b) => b.end - b.start > 1500);
    const ccOf = (el) => getComputedStyle(el).getPropertyValue('--cc').trim() || getComputedStyle(root).getPropertyValue('--acc').trim() || '#f472b6';
    // the map's difficulty curve: grey, filled in the chosen colour up to now; breaks as faint bands
    const drawCurve = (x, W, H, prog, col, o = {}) => {
        const n = curveVals.length, X = (i) => (i / (n - 1)) * W, Y = (v) => H - 1 - v * (H - 3);
        const path = new Path2D(); path.moveTo(0, H); curveVals.forEach((v, i) => path.lineTo(X(i), Y(v))); path.lineTo(W, H); path.closePath();
        if (o.breaks) for (const b of BRKS) { const a = ((b.start - t0) / (t1 - t0)) * W, e = ((b.end - t0) / (t1 - t0)) * W; x.fillStyle = b === o.hl ? 'rgba(255,255,255,.22)' : 'rgba(255,255,255,.07)'; x.fillRect(a, 0, e - a, H); }
        x.fillStyle = 'rgba(255,255,255,.17)'; x.fill(path);
        x.save(); x.beginPath(); x.rect(0, 0, Math.max(0, prog) * W, H); x.clip(); x.fillStyle = col; x.globalAlpha = .92; x.fill(path); x.restore();
        if (o.head !== false) { x.fillStyle = '#fff'; x.fillRect(Math.max(0, prog) * W - 1, 0, 2, H); }
    };
    const curve = (() => { const N = 80, b = new Array(N).fill(0); for (const o of objs) b[Math.min(N - 1, Math.floor(((o.time - t0) / (t1 - t0)) * N))]++; const sm = b.map((_, i) => (b[i - 2] || 0) * .1 + (b[i - 1] || 0) * .2 + b[i] * .4 + (b[i + 1] || 0) * .2 + (b[i + 2] || 0) * .1); const mx = Math.max(...sm, 1); let d = 'M0 60'; sm.forEach((v, i) => { d += ` L${(i / (N - 1)) * 400} ${60 - (v / mx) * 54}`; }); return d + ' L400 60Z'; })();
    // pp: the player's live number, and "if no misses so far" from the same server
    const fcPp = { times: null, vals: null };
    (function loadFcPp() {
        const bm = ctx.bm; if (!bm || !bm.beatmap_id || MODE === 3) return;
        let comboMax = 0; const states = [];
        // osu!taiko: every note so far hit (a miss counted as a GREAT), the combo unbroken; drumrolls
        // and swells don't count, as in the live pp (player.js ppStatesFor)
        if (MODE === 1) for (const e of prep.events || []) {
            const c = e.countsAfter || {};
            states.push({ t: e.jt, n: states.length + 1, combo: states.length + 1, n300: (c[300] || 0) + (c.MISS || 0), n100: c[100] || 0, miss: 0 });
        }
        // osu!catch: every fruit and droplet so far caught (a missed one counted as caught, the combo
        // unbroken); tiny droplets as they were (missing them never breaks a combo)
        if (MODE === 2) for (const o of prep.flat || []) {
            if (o.kind !== 'fruit' && o.kind !== 'droplet') continue;
            const c = o.countsAfter || {};
            const nf = states.length ? states[states.length - 1] : { n300: 0, n100: 0 };
            const fruit = nf.n300 + (o.kind === 'fruit' ? 1 : 0), drop = nf.n100 + (o.kind === 'droplet' ? 1 : 0);
            states.push({ t: o.time, n: states.length + 1, combo: fruit + drop, n300: fruit, n100: drop, n50: c.TINY || 0, katu: c.TINYMISS || 0, miss: 0 });
        }
        if (MODE === 0) for (const e of ev) {
            if (typeof e.combo === 'number') comboMax += e.combo; else if (e.combo === 'break') comboMax += 1;
            if (!e.count) continue;
            const c = e.countsAfter;
            states.push({ t: e.jt, n: states.length + 1, combo: comboMax, n300: c[300] + c.MISS, n100: c[100], n50: c[50], miss: 0, lt: e.ltAfter || 0, se: e.seAfter || 0 });
        }
        if (window.replayThinStates) states.splice(0, states.length, ...window.replayThinStates(states));
        fetch(window.REPLAY_PP_ENDPOINT || '/.netlify/functions/replay-pp', { method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: Number(bm.beatmap_id), mods: session.replay.mods >>> 0, mode: MODE, states: states.map(({ t: _t, ...r }) => r) }) })
            .then((r) => (r.ok ? r.json() : null)).then((d) => { if (d && Array.isArray(d.pp) && d.pp.length === states.length) { fcPp.times = states.map((s) => s.t); fcPp.vals = d.pp; } }).catch(() => {});
    })();
    const fcPpAt = (t) => { if (!fcPp.times) return null; let lo = 0, hi = fcPp.times.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (fcPp.times[m] <= t) { r = m; lo = m + 1; } else hi = m - 1; } return r < 0 ? 0 : fcPp.vals[r]; };
    const livePp = () => { const v = parseFloat(((document.getElementById('rp-pp') || {}).textContent || '').replace(/,/g, '')); return Number.isFinite(v) ? v : null; };
    const rankStd = (c) => { const c50 = c[50] || 0; const n = c[300] + c[100] + c50 + c.MISS; if (!n) return 'SS'; const r3 = c[300] / n, r5 = c50 / n; if (r3 === 1) return 'SS'; if (r3 > .9 && r5 <= .01 && !c.MISS) return 'S'; if ((r3 > .8 && !c.MISS) || r3 > .9) return 'A'; if ((r3 > .7 && !c.MISS) || r3 > .8) return 'B'; if (r3 > .6) return 'C'; return 'D'; };
    // osu! and taiko go by the share of 300s and misses as osu!stable does (taiko: no 50s, so S needs no miss);
    // catch and mania by accuracy
    const rankOf = (c, acc) => { if (MODE === 0 || MODE === 1) return rankStd(c); const a = acc ?? 100; if (a >= 100) return 'SS'; const th = MODE === 2 ? [98, 94, 90, 85] : [95, 90, 80, 70]; return a > th[0] ? 'S' : a > th[1] ? 'A' : a > th[2] ? 'B' : a > th[3] ? 'C' : 'D'; };
    const RANKS = ['SS', 'S', 'A', 'B', 'C', 'D'];
    const silver = !!prep.hidden || !!((session.replay.mods >>> 0) & 1024); // HD or FL make S / SS silver
    const rankBg = (r) => (r === 'SS' || r === 'S') ? (silver ? 'linear-gradient(#f8fafc,#94a3b8)' : 'linear-gradient(#fde68a,#f59e0b)') : r === 'A' ? 'linear-gradient(#bbf7d0,#22c55e)' : r === 'B' ? 'linear-gradient(#bfdbfe,#3b82f6)' : r === 'C' ? 'linear-gradient(#e9d5ff,#a855f7)' : 'linear-gradient(#fecaca,#ef4444)';
    const JC = { 300: '#7dd3fc', 100: '#86efac', 50: '#fcd34d', MISS: '#f87171' };
    // a colour for every key; mania mirrors them from the outside in, like most mania skins
    const KEYPAL = ['#f472b6', '#93c5fd', '#fcd34d', '#c4b5fd', '#86efac', '#fdba74', '#67e8f9', '#fca5a5', '#d8b4fe', '#bef264'];
    const keyCol = keyNames.map((_, i, a) => { if (MODE !== 3) return i ? KEYPAL[i % KEYPAL.length] : 'var(--acc)'; const n = a.length, m = Math.min(i, n - 1 - i); return n % 2 && i === (n - 1) / 2 ? '#fcd34d' : ['#e5e7eb', '#7cc4ff', '#c4b5fd', '#86efac', '#fdba74'][m % 5]; });
    const ease = (cur, target, dt, tau, jumped) => (jumped || state.numbers === 'jump' ? target : cur + (target - cur) * (1 - Math.exp(-dt / tau)));
    const fitCanvas = (cv) => { const W = cv.clientWidth, H = cv.clientHeight, dpr = window.devicePixelRatio || 1; if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); } const x = cv.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, W, H); return [x, W, H]; };

    // the skin's bitmap digits on a canvas
    // the score: the skin's score font (taiko keeps it as swellDigits; catch and mania load only the combo font)
    // no digits of its own (catch, taiko and mania without a skin): osu!'s default ones
    let defFont = null;
    if (window.replaySkin && window.replaySkin.loadDefaultStd) window.replaySkin.loadDefaultStd().then((d) => { defFont = d && d.comboFont; }).catch(() => {});
    const skinFont = (kind) => ownFont(kind) || defFont;
    const ownFont = (kind) => { const sk = view.skin || prep.defaultSkin; if (!sk) return null; if (kind === 'score') return sk.scoreFont || (sk.swellDigits ? { digits: sk.swellDigits, overlap: sk.swellOverlap || 0 } : null) || sk.comboFont || (sk.comboDigits ? { digits: sk.comboDigits, overlap: sk.comboOverlap || 0 } : null); return sk.comboFont || (sk.comboDigits ? { digits: sk.comboDigits, overlap: sk.comboOverlap || 0 } : null); };
    function drawSkinText(cv, font, text, hCqw, tint) {
        const W = root.clientWidth || 1000;
        const hPx = (hCqw / 100) * W;
        const glyph = (ch) => (ch === 'x' ? font.x : /\d/.test(ch) ? font.digits[Number(ch)] : null);
        const gs = text.split('').map(glyph).filter(Boolean);
        if (!gs.length) return;
        const k = hPx / (gs[0].bmp.height * gs[0].s);
        const ov = (font.overlap || 0) * k;
        const ws = gs.map((g) => g.bmp.width * g.s * k);
        const total = ws.reduce((a, b) => a + b, 0) - ov * (gs.length - 1);
        const dpr = window.devicePixelRatio || 1;
        cv.width = Math.ceil(total * dpr); cv.height = Math.ceil(hPx * dpr);
        cv.style.width = `${total}px`; cv.style.height = `${hPx}px`;
        const x = cv.getContext('2d'); x.scale(dpr, dpr);
        let dx = 0; gs.forEach((g, i) => { x.drawImage(g.bmp, dx, 0, ws[i], g.bmp.height * g.s * k); dx += ws[i] - ov; });
        if (tint) { x.globalCompositeOperation = 'source-atop'; x.fillStyle = tint; x.fillRect(0, 0, total, hPx); }
    }
    const odoHtml = (n, size, weight = 300) => `<div class="odo tn" style="font-size:${size}cqw;font-weight:${weight}">${Array.from({ length: n }, (_, i) => `<div class="col${i && (n - i) % 3 === 0 ? ' gap' : ''}"><div class="strip">${'0123456789'.split('').map((d) => `<span>${d}</span>`).join('')}</div></div>`).join('')}</div>`;
    const setOdo = (strips, n, v) => { const s = String(Math.max(0, Math.round(v))).padStart(n, '0').slice(-n); s.split('').forEach((d, k) => { strips[k].style.transform = `translateY(${-Number(d) * 10}%)`; }); };
    const tickCol = (off) => { const ao = Math.abs(off); return ao <= w[300] ? '#7dd3fc' : ao <= w[100] ? '#86efac' : '#fcd34d'; };

    // ---------- parts: build(el, style) returns update(S) ----------
    const B = {};
    B.player = (el, st) => {
        if (st === 'name') { el.innerHTML = `<div style="font-size:1.3cqw;font-weight:800;text-shadow:0 0 .6cqw rgba(0,0,0,.8)">${hx(player)}${flag && flag.src ? ` <img src="${flag.src}" style="height:.9cqw">` : ''}</div>`; return () => {}; }
        el.classList.add('card'); el.style.cssText += ';display:flex;gap:.8cqw;align-items:center;padding:.55cqw .9cqw .55cqw .55cqw';
        el.innerHTML = `<div style="width:3.3cqw;height:3.3cqw;border-radius:.6cqw;flex:none;display:grid;place-items:center;font-weight:800;font-size:1.3cqw;color:#1a1020;background:${ava && ava.src ? `url('${ava.src}') center/cover` : 'linear-gradient(135deg,var(--acc),#a78bfa)'}">${ava && ava.src ? '' : player.slice(0, 1)}</div>
            <div><b style="font-size:1.05cqw;display:flex;gap:.35cqw;align-items:center">${hx(player)}${flag && flag.src ? `<img src="${flag.src}" style="height:.85cqw;border-radius:.12cqw">` : ''}</b><div class="dim" style="font-size:.72cqw;white-space:nowrap">${whoStats || modsText}</div></div>`;
        return () => {};
    };
    const ppLine = '<div class="dim ppl" style="font-size:.8cqw;margin-top:.25cqw;text-align:center"><b style="color:#fde68a;font-size:1.1cqw" class="tn ppv">–</b> pp</div>';
    // pp under the score: the card style shows it unless turned off, the others when turned on
    const scorePp = (st, it) => (st === 'card' ? !(it && it.pp === false) : !!(it && it.pp));
    B.score = (el, st, it) => {
        const showPp = scorePp(st, it);
        const ppUp = () => { const ppv = el.querySelector('.ppv'); let shown = 0; return (S) => { if (!ppv) return; if (S.pp != null) shown = ease(shown, S.pp, S.dt, 200, S.jumped); ppv.textContent = S.pp == null ? '–' : Math.round(shown); }; };
        if (st === 'skin') {
            el.innerHTML = `<canvas class="skin"></canvas>${showPp ? ppLine : ''}`; const cv = el.querySelector('canvas'); let last = ''; const pu = ppUp();
            return (S) => { pu(S); const f = skinFont('score'); const s2 = String(Math.round(S.score)).padStart(8, '0'); if (!f) return; if (s2 !== last || S.resized) { last = s2; drawSkinText(cv, f, s2, 3.2); } };
        }
        if (st === 'mini') {
            el.innerHTML = `<div class="tn" style="font-size:2.6cqw;font-weight:200;letter-spacing:.06cqw;text-align:center"></div>${showPp ? ppLine : ''}`; const n = el.firstChild; let shown = 0; const pu = ppUp();
            return (S) => { pu(S); shown = ease(shown, S.score, S.dt, 90, S.jumped); n.textContent = Math.round(shown).toLocaleString(); };
        }
        if (st === 'card') { el.classList.add('card'); el.style.padding = '.45cqw 1.1cqw .5cqw'; }
        el.style.textAlign = 'center';
        el.innerHTML = `${odoHtml(8, st === 'card' ? 2.4 : 3)}${st === 'card' ? '' : '<div class="beats"><i></i><i></i><i></i><i></i></div>'}${showPp ? ppLine : ''}`;
        const strips = [...el.querySelectorAll('.strip')], beats = [...el.querySelectorAll('.beats i')]; const pu = ppUp();
        el.querySelector('.odo').style.textShadow = '0 0 calc(.4cqw + var(--p) * var(--pw) * var(--k) * 1.2cqw) rgba(var(--acc-a), .8)';
        let last = -1;
        return (S) => {
            if (S.score !== last) { last = S.score; setOdo(strips, 8, S.score); }
            beats.forEach((b, k) => { b.className = k === S.bi % 4 && S.pulse > 0 ? (S.bi === 0 ? 'on down' : 'on') : ''; });
            pu(S);
        };
    };
    B.acc = (el, st) => {
        if (st === 'num') {
            el.innerHTML = `<div class="tn" style="font-size:1.9cqw;font-weight:600;text-align:right;text-shadow:0 0 .5cqw rgba(0,0,0,.6)"></div>`; const n = el.firstChild; let shown = 100;
            return (S) => { shown = ease(shown, S.acc, S.dt, 110, S.jumped); n.innerHTML = `${shown.toFixed(2)}<span class="dim" style="font-size:1cqw">%</span>`; };
        }
        if (st === 'ring') {
            el.classList.add('card'); el.style.padding = '.5cqw';
            el.innerHTML = `<div style="position:relative;width:6.4cqw;height:6.4cqw"><svg viewBox="0 0 40 40" style="width:100%;height:100%;transform:rotate(-90deg)"><circle cx="20" cy="20" r="17" fill="none" stroke="rgba(255,255,255,.12)" stroke-width="3.2"/><circle class="arc" cx="20" cy="20" r="17" fill="none" stroke="var(--acc)" stroke-width="3.2" stroke-linecap="round" stroke-dasharray="106.8" stroke-dashoffset="0"/></svg>
                <div style="position:absolute;inset:0;display:grid;place-items:center;text-align:center;line-height:1"><div><b class="rk" style="font-size:2cqw;font-weight:900;display:inline-block;-webkit-background-clip:text;background-clip:text;color:transparent"></b><div class="tn an" style="font-size:.75cqw;margin-top:.15cqw"></div></div></div></div>`;
            const arc = el.querySelector('.arc'), rk = el.querySelector('.rk'), an = el.querySelector('.an'); let shown = 100, lastR = '';
            return (S) => { shown = ease(shown, S.acc, S.dt, 110, S.jumped); const f = Math.max(0, Math.min(1, (shown - 80) / 20)); arc.setAttribute('stroke-dashoffset', (106.8 * (1 - f)).toFixed(2)); an.textContent = shown.toFixed(2) + '%';
                if (S.rank !== lastR) { lastR = S.rank; rk.textContent = S.rank; rk.style.backgroundImage = rankBg(S.rank); rk.animate([{ transform: 'scale(1.6)', opacity: .3 }, { transform: 'scale(1)', opacity: 1 }], { duration: 450, easing: 'cubic-bezier(.3,1.5,.45,1)' }); } };
        }
        el.classList.add('card'); el.style.cssText += ';display:flex;align-items:center;gap:1cqw;padding:.45cqw 1.1cqw .45cqw .7cqw';
        el.innerHTML = `<div class="rank"><div class="strip">${RANKS.map((r) => `<span style="background-image:${rankBg(r)}">${r}</span>`).join('')}</div></div>
            <div><div class="lbl">Accuracy</div><div class="tn an" style="font-size:1.9cqw;font-weight:700;line-height:1.05"></div></div>`;
        const strip = el.querySelector('.strip'), an = el.querySelector('.an'); let shown = 100, lastR = '';
        return (S) => { shown = ease(shown, S.acc, S.dt, 110, S.jumped); an.innerHTML = `${shown.toFixed(2)}<span class="dim" style="font-size:.9cqw">%</span>`; if (S.rank !== lastR) { lastR = S.rank; strip.style.transform = `translateY(${-RANKS.indexOf(S.rank) * 3.6}cqw)`; } };
    };
    B.combo = (el, st) => {
        if (st === 'skin') {
            el.innerHTML = '<canvas class="skin"></canvas>'; const cv = el.firstChild; let last = ''; cv.style.transformOrigin = 'left bottom';
            return (S) => { const f = skinFont('combo'); const s = `${S.combo}x`; if (!f) return; if (s !== last || S.resized) { last = s; drawSkinText(cv, f, s, 4.2); }
                const cb = (S.t - S.comboAt) / 180; cv.style.transform = cb >= 0 && cb < 1 ? `scale(${1 + .12 * Math.pow(1 - cb, 2)})` : ''; };
        }
        el.innerHTML = `<span class="cn tn"></span>`; const cn = el.firstChild; let last = -1;
        return (S) => {
            if (S.combo !== last) { last = S.combo; cn.innerHTML = `${S.combo}<small>x</small>`; }
            let tf = '';
            if (st === 'beat') tf = `scale(${1 + S.pulse * S.pw * .08 * (1 + S.kiai)})`;
            else { const cb = (S.t - S.comboAt) / 180; if (cb >= 0 && cb < 1) tf = `scale(${1 + .16 * Math.pow(1 - cb, 2)})`; }
            const bk = (S.t - S.breakAt) / 380;
            if (bk >= 0 && bk < 1) tf += ` translateX(${Math.sin(bk * 30) * (1 - bk) * .5}cqw)`;
            cn.style.transform = tf; cn.style.color = bk >= 0 && bk < 1 ? `rgb(255,${Math.round(120 + 135 * bk)},${Math.round(120 + 135 * bk)})` : '';
        };
    };
    B.judg = (el, st) => {
        const ks = JK;
        if (st === 'pie') {
            el.classList.add('card'); el.style.cssText += ';display:flex;gap:.9cqw;align-items:center;padding:.6cqw .9cqw';
            el.innerHTML = `<div class="donut" style="width:5.6cqw;height:5.6cqw;border-radius:50%;position:relative;flex:none"><div style="position:absolute;inset:.9cqw;border-radius:50%;background:rgba(12,13,22,.92);display:grid;place-items:center"><b class="tn tot" style="font-size:.95cqw"></b></div></div>
                <div style="display:grid;gap:.15cqw;font-size:.75cqw">${ks.map((k) => `<div style="display:flex;gap:.6cqw;justify-content:space-between"><span style="color:${JCOL(k)};font-weight:800">${jlab(k)}</span><b class="tn v${k}">0</b></div>`).join('')}</div>`;
            const donut = el.querySelector('.donut'), tot = el.querySelector('.tot'), vs = Object.fromEntries(ks.map((k) => [k, el.querySelector('.v' + k)])); let lastKey = '';
            return (S) => { const c = S.raw, n = ks.reduce((a, k) => a + c[k], 0); const key = ks.map((k) => c[k]).join(); if (key === lastKey) return; lastKey = key;
                let a = 0; donut.style.background = n ? `conic-gradient(${ks.map((k) => { const s = a; a += (c[k] / n) * 360; return `${JCOL(k)} ${s}deg ${a}deg`; }).join(',')})` : 'rgba(255,255,255,.12)'; tot.textContent = n; ks.forEach((k) => { vs[k].textContent = c[k]; }); };
        }
        if (st === 'skin') {
            el.style.cssText += ';display:grid;grid-template-columns:auto auto;gap:.35cqw .8cqw;align-items:center';
            el.innerHTML = ks.map((k) => `<div style="display:contents"><span style="color:${JCOL(k)};font-weight:800;font-size:.8cqw">${jlab(k)}</span><canvas class="skin c${k}" style="justify-self:end"></canvas></div>`).join('');
            const cvs = Object.fromEntries(ks.map((k) => [k, el.querySelector('.c' + k)])); const last = {};
            return (S) => { const f = skinFont('score'); if (!f) return; for (const k of ks) { const s = String(S.raw[k]); if (s !== last[k] || S.resized) { last[k] = s; drawSkinText(cvs[k], f, s, 1.5); } } };
        }
        const pills = st === 'pills';
        el.innerHTML = pills ? `<div class="pills">${ks.map((k) => `<div class="pill" data-k="${k}" style="--c:${JCOL(k)}"><span>${jlab(k)}</span><b class="tn">0</b></div>`).join('')}</div>`
            : `<div style="display:grid;gap:.32cqw">${ks.map((k) => `<div class="jr" data-k="${k}" style="--c:${JCOL(k)}"><span>${jlab(k)}</span><b class="tn">0</b></div>`).join('')}</div>`;
        const rows = {}; el.querySelectorAll('[data-k]').forEach((r) => { rows[r.dataset.k] = { r, b: r.querySelector('b'), last: 0, at: -1e9 }; });
        return (S) => { for (const k of ks) { const j = rows[k], v = S.raw[k]; if (v !== j.last) { if (v > j.last && !S.jumped) j.at = S.t; j.last = v; j.b.textContent = v; }
            const a = (S.t - j.at) / (k === '300' ? 160 : 450); const on = a >= 0 && a < 1;
            j.r.style.setProperty('--f', on ? ((1 - a) * (k === '300' ? .18 : .55)).toFixed(3) : '0'); j.b.style.setProperty('--s', on ? (1 + (1 - a) * (k === '300' ? .12 : .35)).toFixed(3) : '1'); } };
    };
    B.he = (el, st) => {
        // osu!catch has no timing: stable's colour meter instead (js/replay/hitmeter.js), one square per catch
        if (MODE === 2) {
            // 26 squares 21.8 apart 23.68 on a 768-tall screen: in cqw of this 16:9 box (56.25 cqw tall)
            const k = 56.25 / 768, wq = (26 * 23.68 - 1.88) * k, hq = 21.8 * k;
            el.innerHTML = `<canvas style="width:${wq.toFixed(2)}cqw;height:${hq.toFixed(2)}cqw;display:block"></canvas>`;
            const cv = el.querySelector('canvas');
            return (S) => {
                const [x, W, H] = fitCanvas(cv); x.clearRect(0, 0, W, H);
                const hits = prep.meterHits; if (!hits || !window.replayHitMeter) return;
                const h = (H * 768) / 21.8; // the meter stands on the bottom of an h-tall screen: lift it onto this canvas
                x.save(); x.translate(0, H - h); window.replayHitMeter.drawColour(x, { cx: W / 2, h, t: S.t, hits }); x.restore();
            };
        }
        let urShown = 0;
        const urTxt = (S) => { urShown = ease(urShown, S.ur, S.dt, 140, S.jumped); return urShown.toFixed(1); };
        if (st === 'ur') { el.innerHTML = `<div class="tn" style="font-size:1.6cqw;font-weight:700;text-align:center;text-shadow:0 0 .5cqw rgba(0,0,0,.6)"><span class="dim" style="font-size:.8cqw">UR </span><b></b></div>`; const b = el.querySelector('b'); return (S) => { b.textContent = urTxt(S); }; }
        if (st === 'line') {
            el.innerHTML = `<div class="ur">UR <b class="tn"></b></div><canvas style="width:21cqw;height:4cqw;display:block;border-radius:.4cqw"></canvas>`; const ub = el.querySelector('b'), cv = el.querySelector('canvas');
            return (S) => { ub.textContent = urTxt(S); const [x, W, H] = fitCanvas(cv);
                x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(0, 0, W, H); const yOf = (o) => H / 2 + Math.max(-1, Math.min(1, o / span)) * (H / 2 - 2);
                for (const [lim, c] of [[w[100], 'rgba(134,239,172,.1)'], [w[300], 'rgba(125,211,252,.18)']]) { x.fillStyle = c; x.fillRect(0, yOf(-lim), W, yOf(lim) - yOf(-lim)); }
                x.fillStyle = 'rgba(255,255,255,.6)'; x.fillRect(0, H / 2, W, 1);
                const WIN = 8000; for (const o of S.recentAll) { const age = (S.t - o.t) / WIN; if (age > 1) continue; x.fillStyle = tickCol(o.off); x.globalAlpha = 1 - age * .7; x.beginPath(); x.arc(W * (1 - age), yOf(o.off), 2.2, 0, 7); x.fill(); } x.globalAlpha = 1; };
        }
        if (st === 'arc') {
            el.innerHTML = `<svg viewBox="-110 -112 220 122" style="width:18cqw;height:10cqw;display:block;overflow:visible"><path d="M-98.5 -17.4 A100 100 0 0 1 98.5 -17.4" fill="none" stroke="rgba(252,211,77,.5)" stroke-width="5"/>
                <path class="a100" fill="none" stroke="rgba(134,239,172,.6)" stroke-width="5"/><path class="a300" fill="none" stroke="rgba(125,211,252,.8)" stroke-width="5"/><g class="tks"></g><line x1="0" y1="-112" x2="0" y2="-86" stroke="#fff" stroke-width="2"/><path class="avg" d="M0 -80 l-5 -8 h10z" fill="var(--acc)"/></svg><div class="ur" style="margin-top:-5cqw">UR <b class="tn"></b></div>`;
            const ang = (o) => Math.max(-1, Math.min(1, o / span)) * 80 * Math.PI / 180;
            const arcPath = (lim) => { const a = ang(lim); return `M${-100 * Math.sin(a)} ${-100 * Math.cos(a)} A100 100 0 0 1 ${100 * Math.sin(a)} ${-100 * Math.cos(a)}`; };
            el.querySelector('.a100').setAttribute('d', arcPath(w[100])); el.querySelector('.a300').setAttribute('d', arcPath(w[300]));
            const g = el.querySelector('.tks'), avg = el.querySelector('.avg'), ub = el.querySelector('b'); let avgShown = 0;
            return (S) => { ub.textContent = urTxt(S); g.innerHTML = S.recent.map((o) => { const a = ang(o.off), age = (S.t - o.t) / 3000; return `<line x1="${(92 * Math.sin(a)).toFixed(1)}" y1="${(-92 * Math.cos(a)).toFixed(1)}" x2="${(108 * Math.sin(a)).toFixed(1)}" y2="${(-108 * Math.cos(a)).toFixed(1)}" stroke="${tickCol(o.off)}" stroke-width="2" opacity="${(1 - age).toFixed(2)}"/>`; }).join('');
                avgShown = ease(avgShown, S.avgOff, S.dt, 160, S.jumped); avg.setAttribute('transform', `rotate(${(ang(avgShown) * 180 / Math.PI).toFixed(2)})`); };
        }
        el.innerHTML = `<div class="ur">UR <b class="tn"></b></div><div class="heb"><i class="z" style="left:0;width:100%;background:rgba(252,211,77,.5)"></i>
            <i class="z" style="left:${50 - (w[100] / span) * 50}%;width:${(w[100] / span) * 100}%;background:rgba(134,239,172,.55)"></i><i class="z" style="left:${50 - (w[300] / span) * 50}%;width:${(w[300] / span) * 100}%;background:rgba(125,211,252,.75)"></i>
            <span class="tks"></span><i class="mid"></i><i class="avg"></i></div>`;
        const ub = el.querySelector('b'), tks = el.querySelector('.tks'), avg = el.querySelector('.avg'); let avgShown = 0;
        return (S) => { ub.textContent = urTxt(S);
            tks.innerHTML = S.recent.map((o) => { const age = (S.t - o.t) / 3000, born = (S.t - o.t) / 120; return `<i class="tk" style="left:${50 + Math.max(-1, Math.min(1, o.off / span)) * 50}%;background:${tickCol(o.off)};opacity:${((1 - age) * .95).toFixed(2)};transform:scaleY(${born < 1 ? .3 + .7 * born : 1})"></i>`; }).join('');
            avgShown = ease(avgShown, S.avgOff, S.dt, 160, S.jumped); avg.style.left = `${50 + Math.max(-1, Math.min(1, avgShown / span)) * 50}%`; };
    };
    B.keys = (el, st) => {
        el.style.cssText += ';display:grid;gap:.4cqw;justify-items:end';
        if (st === 'chart') {
            el.innerHTML = `<div class="dim" style="font-size:.72cqw"><b class="tn kps" style="color:#fff;font-size:1.15cqw">0</b> ${L('次/秒')}</div><div class="bars" style="display:flex;gap:.18cqw;align-items:flex-end;height:4.5cqw"></div><div style="display:flex;gap:.4cqw">${keyNames.map((k, i) => `<div class="key" style="--kc:${keyCol[i]};width:2.8cqw;height:1.9cqw"><b>${k}</b></div>`).join('')}</div>`;
            const bars = el.querySelector('.bars'), kps = el.querySelector('.kps'), caps = [...el.querySelectorAll('.key')];
            return (S) => { kps.textContent = S.kps; const N = 20, out = []; for (let i = N - 1; i >= 0; i--) { const a = S.t - (i + 1) * 500, b = S.t - i * 500; let n = 0; for (const p of S.pressWin) if (p > a && p <= b) n++; out.push(n); }
                bars.innerHTML = out.map((n, i) => `<i style="width:.55cqw;height:${Math.min(100, n * 12) + 4}%;border-radius:.15cqw;background:${i === N - 1 ? 'var(--acc)' : 'rgba(var(--acc-a),.45)'}"></i>`).join('');
                caps.forEach((c, i) => c.classList.toggle('down', !!S.down[keyNames[i]])); };
        }
        const vert = st === 'v', capsOnly = st === 'caps';
        el.innerHTML = `${capsOnly ? '' : `<div class="dim" style="font-size:.72cqw"><b class="tn kps" style="color:#fff;font-size:1.15cqw">0</b> ${L('次/秒')}</div>`}<div class="rows" style="display:${vert ? 'flex' : 'grid'};gap:.4cqw;${vert ? 'align-items:flex-end' : 'justify-items:end'}"></div>`;
        const rowsEl = el.querySelector('.rows'), kps = el.querySelector('.kps');
        const ks = keyNames.map((k, i) => { const r = document.createElement('div'); r.style.setProperty('--kc', keyCol[i]);
            if (vert) { r.style.cssText += ';display:grid;gap:.3cqw;justify-items:center'; r.innerHTML = `<div class="vtrail"></div><div class="key" style="width:2.6cqw"><div><b>${k}</b><small class="tn">0</small></div></div>`; }
            else { r.className = 'kr'; r.innerHTML = `${capsOnly ? '' : '<div class="trail"></div>'}<div class="key"><div><b>${k}</b><small class="tn">0</small></div></div>`; }
            rowsEl.appendChild(r); return { k, trail: r.querySelector('.trail,.vtrail'), key: r.querySelector('.key'), n: r.querySelector('small') }; });
        const WIN = 1100;
        return (S) => { if (kps) kps.textContent = S.kps;
            for (const ke of ks) { ke.key.classList.toggle('down', !!S.down[ke.k]); ke.n.textContent = S.keyCount[ke.k];
                if (!ke.trail) continue; const bars = held[ke.k].filter((h) => h.e > S.t - WIN && h.s <= S.t);
                ke.trail.innerHTML = bars.map((h) => { const r = ((S.t - Math.min(h.e, S.t)) / WIN) * 100, l = ((S.t - h.s) / WIN) * 100; return vert ? `<i style="bottom:${r}%;height:${Math.max(1.5, l - r)}%"></i>` : `<i style="right:${r}%;width:${Math.max(1.5, l - r)}%"></i>`; }).join(''); } };
    };
    B.lb = (el, st) => {
        if (st === 'near') {
            el.classList.add('card'); el.style.cssText += ';width:15cqw;padding:.5cqw .6cqw;display:grid;gap:.3cqw;font-size:.78cqw';
            el.innerHTML = `<div class="up" style="display:flex;justify-content:space-between;gap:.5cqw;padding:0 .45cqw"></div><div class="mine" style="display:flex;justify-content:space-between;gap:.5cqw;padding:.3cqw .45cqw;border-radius:.45cqw;background:linear-gradient(90deg,rgba(var(--acc-a),.55),rgba(var(--acc-a),.1))"></div><div class="dn" style="display:flex;justify-content:space-between;gap:.5cqw;padding:0 .45cqw"></div>`;
            const up = el.querySelector('.up'), mine = el.querySelector('.mine'), dn = el.querySelector('.dn'); let lastPos = -1;
            const line = (e, place, d) => e ? `<span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis"><span class="dim">#${place}</span> ${hx(e.name)}</span><b class="tn" style="color:${d < 0 ? '#fca5a5' : '#86efac'}">${d < 0 ? '−' : '+'}${Math.abs(d).toLocaleString()}</b>` : '<span class="dim">—</span>';
            return (S) => { const above = board[S.pos - 1], below = board[S.pos]; up.innerHTML = line(above, S.pos, S.score - (above ? above.score : 0)); dn.innerHTML = line(below, S.pos + 2, S.score - (below ? below.score : 0));
                mine.innerHTML = `<span><b>#${S.pos + 1}</b> ${hx(player)}</span><b class="tn">${S.score.toLocaleString()}</b>`; if (lastPos >= 0 && S.pos < lastPos && !S.jumped) { mine.classList.remove('pass'); void mine.offsetWidth; mine.classList.add('pass'); } lastPos = S.pos; };
        }
        const stb = st === 'stable';
        el.style.cssText += `;width:${stb ? 12 : 13.5}cqw;height:14cqw`; if (stb) el.classList.add('stb');
        const rows = new Map(), rowH = stb ? 2.8 : 2.5; let lastPos = -1;
        const getRow = (key, name, me) => { let r = rows.get(key); if (!r) { r = document.createElement('div'); r.className = 'lr' + (me ? ' me' : ''); r.innerHTML = stb ? `<span class="nm"></span><span class="sc tn"></span><span class="pos tn"></span>` : `<span class="pos tn"></span><span class="nm"></span><span class="sc tn"></span>`; r.querySelector('.nm').textContent = name; r.style.opacity = '0'; el.appendChild(r); rows.set(key, r); } return r; };
        return (S) => { const shown = []; if (board.length) shown.push({ ...board[0], place: 1 }); for (let k = Math.max(1, S.pos - 3); k < S.pos; k++) shown.push({ ...board[k], place: k + 1 }); shown.push({ key: 'me', name: player, score: S.score, place: S.pos + 1, me: true });
            const keep = new Set(shown.map((s) => s.key)); for (const [k, r] of rows) if (!keep.has(k)) { r.style.opacity = '0'; r.style.transform = `translateY(${5 * rowH}cqw)`; }
            shown.forEach((s, k) => { const r = getRow(s.key, s.name, s.me); r.style.opacity = '1'; r.style.transform = `translateY(${k * rowH + (k > 0 && shown[k - 1].place + 1 < s.place ? .5 : 0)}cqw)`; r.querySelector('.pos').textContent = stb ? s.place : '#' + s.place; r.querySelector('.sc').textContent = s.score.toLocaleString(); });
            if (lastPos >= 0 && S.pos < lastPos && !S.jumped) { const me = rows.get('me'); me.classList.remove('pass'); void me.offsetWidth; me.classList.add('pass'); } lastPos = S.pos; };
    };
    B.map = (el, st) => {
        if (st === 'top') {
            el.innerHTML = '<div class="topbar" style="position:relative;width:100cqw"><i></i></div>'; const i = el.querySelector('i');
            return (S) => { i.style.width = `${S.prog * 100}%`; };
        }
        if (st === 'pie') {
            el.innerHTML = `<div style="display:flex;align-items:center;gap:.6cqw"><div class="tn tt dim" style="font-size:.8cqw;text-shadow:0 0 .4cqw #000"></div><div class="pie" style="width:2.2cqw;height:2.2cqw;border-radius:50%;border:.15cqw solid rgba(255,255,255,.8)"></div></div>`;
            const pie = el.querySelector('.pie'), tt = el.querySelector('.tt');
            return (S) => { pie.style.background = `conic-gradient(rgba(255,255,255,.75) 0 ${S.prog * 100}%, rgba(0,0,0,.25) 0)`; tt.textContent = '-' + fmt(t1 - Math.max(t0, S.t)); };
        }
        el.classList.add('card', 'mapc'); const sid = 'm' + Math.random().toString(36).slice(2, 7);
        el.innerHTML = `<div class="cov" style="background-image:${coverVar}"><div class="t"><b>${hx(meta.Title || '')}</b><span>${hx(meta.Version || '')} · mapped by ${hx(meta.Creator || '')}</span></div></div>
            <div class="row">${statChips().slice(0, 3).map(([k, v]) => `<span>${k} <b>${v}</b></span>`).join('')}<span class="bpm">BPM <b class="bv">0</b></span><span style="margin-left:auto;color:#fbbf24;font-weight:800">${modsText.replace(/[^A-Z0-9 ]/g, '').trim()}</span></div>
            <svg viewBox="0 0 400 60" preserveAspectRatio="none"><defs><clipPath id="hdd${sid}"><rect class="dr" x="0" y="0" width="0" height="60"/></clipPath><linearGradient id="hdg${sid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--cc)"/><stop offset="1" style="stop-color:var(--cc);stop-opacity:.12"/></linearGradient></defs>
            <path d="${curve}" fill="rgba(255,255,255,.13)"/><path d="${curve}" fill="url(#hdg${sid})" clip-path="url(#hdd${sid})"/><rect class="hd" y="0" width="2" height="60" fill="#fff"/></svg><div class="time tn"><span class="tn0"></span><span>${fmt(t1 - t0)}</span></div>`;
        requestAnimationFrame(() => { const b = el.querySelector('.t b'); if (b && b.scrollWidth > b.parentElement.clientWidth) b.classList.add('mq'); });
        const dr = el.querySelector('.dr'), hd = el.querySelector('.hd'), tn0 = el.querySelector('.tn0'), bv = el.querySelector('.bv');
        return (S) => { dr.setAttribute('width', S.prog * 400); hd.setAttribute('x', S.prog * 400 - 1); hd.setAttribute('opacity', (.45 + S.pulse * .55).toFixed(2)); tn0.textContent = fmt(S.t - t0); bv.textContent = S.bpm; };
    };
    B.pp = (el, st) => {
        let shown = 0, fcShown = 0;
        if (st === 'num') { el.innerHTML = `<div class="tn" style="font-size:2cqw;font-weight:800;text-shadow:0 0 .6cqw rgba(0,0,0,.6)"><span class="v">0</span><span class="dim" style="font-size:1cqw"> pp</span></div>`; const v = el.querySelector('.v');
            return (S) => { if (S.pp != null) shown = ease(shown, S.pp, S.dt, 200, S.jumped); v.textContent = Math.round(shown); }; }
        el.classList.add('card'); el.style.cssText += ';padding:.5cqw 1cqw;min-width:10cqw';
        el.innerHTML = `<div class="lbl">Performance</div><div class="tn" style="font-size:2cqw;font-weight:800;line-height:1.05"><span class="v">0</span><span class="dim" style="font-size:.9cqw"> pp</span></div>
            <div class="dim fcl" style="font-size:.72cqw;margin-top:.2cqw">${L('FC 時')} <b class="tn f" style="color:#fde68a">–</b> pp</div><div class="fcl" style="height:.3cqw;border-radius:.2cqw;background:rgba(255,255,255,.12);margin-top:.35cqw;overflow:hidden"><i class="bar" style="display:block;height:100%;width:0;background:linear-gradient(90deg,var(--acc),#fde68a);transition:width .3s"></i></div>`;
        const v = el.querySelector('.v'), f = el.querySelector('.f'), bar = el.querySelector('.bar');
        // mania has no FC pp (loadFcPp): no "FC 時" line or bar there
        if (MODE === 3) el.querySelectorAll('.fcl').forEach((n) => n.remove());
        return (S) => { if (S.pp != null) shown = ease(shown, S.pp, S.dt, 200, S.jumped); v.textContent = Math.round(shown); if (S.fcPp != null) { fcShown = ease(fcShown, S.fcPp, S.dt, 200, S.jumped); f.textContent = Math.round(fcShown); bar.style.width = `${Math.min(100, (shown / Math.max(1, fcShown)) * 100)}%`; } };
    };
    B.hp = (el, st) => {
        if (st === 'ecg') {
            el.innerHTML = '<canvas style="width:24cqw;height:3.2cqw;display:block"></canvas>'; el.classList.add('cx'); const cv = el.firstChild;
            return (S) => { const [x, W, H] = fitCanvas(cv);
                const tp = tpAt(S.t); const bl = tp ? tp.beatLength : 500; const WIN = 3000; const col = S.hp > .5 ? '#86efac' : S.hp > .25 ? '#fcd34d' : '#f87171';
                x.strokeStyle = col; x.lineWidth = 1.6; x.shadowColor = col; x.shadowBlur = 6; x.beginPath();
                for (let px = 0; px <= W; px += 1.5) { const tt = S.t - (1 - px / W) * WIN; const ph = tp ? (((tt - tp.time) / bl) % 1 + 1) % 1 : 0; const h = Math.max(.15, hpAt(tt));
                    let y = 0; if (ph < .06) y = -Math.sin(ph / .06 * Math.PI) * h; else if (ph < .1) y = Math.sin((ph - .06) / .04 * Math.PI) * .35 * h; const yy = H / 2 + y * (H / 2 - 2); px ? x.lineTo(px, yy) : x.moveTo(px, yy); }
                x.stroke(); x.shadowBlur = 0; x.fillStyle = col; x.font = `700 ${H * .32}px Segoe UI`; x.fillText(`${Math.round(S.hp * 100)}%`, 2, H * .32); };
        }
        if (st === 'skin') {
            /* the replay mode's own skin bar (view.hudSkin, loaded by the player for this mode). It may still be loading
               when the layout is built (the bar then stayed the plain one for the whole replay, or showed what an
               earlier replay had): look again each frame until it is in */
            let drawn = null; // 'plain' | 'img'
            let i = null, cv = null;
            const plain = () => { el.innerHTML = '<div style="width:30cqw;height:1cqw;border-radius:.2cqw;background:rgba(0,0,0,.4);overflow:hidden"><i style="display:block;height:100%;background:linear-gradient(90deg,#fff,#cfe8ff)"></i></div>'; i = el.querySelector('i'); drawn = 'plain'; };
            plain();
            return (S) => {
                const sk = view.hudSkin;
                const bar = sk && sk['scorebar-colour'];
                if (bar && drawn !== 'img') { el.innerHTML = '<canvas style="display:block"></canvas>'; cv = el.firstChild; drawn = 'img'; }
                if (drawn === 'plain') { i.style.width = `${S.hpShown * 100}%`; return; }
                const k = (root.clientHeight / 768); const bw = bar.bmp.width * bar.s * k, bh = bar.bmp.height * bar.s * k, dpr = window.devicePixelRatio || 1;
                if (cv.width !== Math.round(bw * dpr)) { cv.width = Math.round(bw * dpr); cv.height = Math.round(bh * dpr); cv.style.width = `${bw}px`; cv.style.height = `${bh}px`; }
                const x = cv.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, bw, bh); x.save(); x.beginPath(); x.rect(0, 0, bw * S.hpShown, bh); x.clip(); x.drawImage(bar.bmp, 0, 0, bw, bh); x.restore();
            };
        }
        el.classList.add('cx'); el.innerHTML = `<div style="width:24cqw;height:.4cqw;border-radius:.3cqw;background:rgba(255,255,255,.12)"><i style="display:block;height:100%;border-radius:.3cqw"></i></div>`; const i = el.querySelector('i');
        return (S) => { i.style.width = `${S.hpShown * 100}%`; i.style.background = S.hp > .5 ? 'linear-gradient(90deg,rgba(var(--acc-a),.5),var(--acc))' : S.hp > .25 ? '#fcd34d' : '#f87171'; i.style.boxShadow = `0 0 ${(.3 + S.pulse * S.pw * .8).toFixed(2)}cqw var(--acc)`; };
    };
    B.acccurve = (el) => {
        el.classList.add('card'); el.style.cssText += ';padding:.45cqw .6cqw'; el.innerHTML = `<div class="lbl">Accuracy</div><canvas style="width:13cqw;height:4.5cqw;display:block;margin-top:.2cqw"></canvas>`; const cv = el.querySelector('canvas');
        return (S) => { const [x, W, H] = fitCanvas(cv);
            const pts = counted.filter((e) => e.jt <= S.t); if (pts.length < 2) return; const mn = Math.min(.9, ...pts.map((e) => e.accAfter)); const X = (tt) => ((tt - t0) / (t1 - t0)) * W, Y = (a) => H - ((a - mn) / (1 - mn)) * (H - 3) - 1;
            const acc = getComputedStyle(root).getPropertyValue('--acc'); const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, acc); g.addColorStop(1, 'transparent');
            x.beginPath(); x.moveTo(X(pts[0].jt), H); for (const e of pts) x.lineTo(X(e.jt), Y(e.accAfter)); x.lineTo(X(pts[pts.length - 1].jt), H); x.closePath(); x.globalAlpha = .35; x.fillStyle = g; x.fill(); x.globalAlpha = 1;
            x.beginPath(); pts.forEach((e, k) => (k ? x.lineTo(X(e.jt), Y(e.accAfter)) : x.moveTo(X(e.jt), Y(e.accAfter)))); x.strokeStyle = acc; x.lineWidth = 1.5; x.stroke();
            x.fillStyle = 'rgba(255,255,255,.5)'; x.font = `${H * .22}px Segoe UI`; x.fillText(`${(mn * 100).toFixed(0)}%`, 2, H - 3); };
    };
    B.pop = (el, st) => {
        el.classList.add('cx'); el.innerHTML = '<div class="popz"></div>'; const z = el.firstChild;
        return (S) => { for (const e of S.newJudg) { if (e.result === '300') continue; const d = document.createElement('div'); d.className = 'pp1'; d.textContent = e.label || e.result; d.style.color = JCOL(e.label || e.result) || JC[e.result]; d.style.fontSize = e.result === 'MISS' ? '2cqw' : '2.4cqw'; d.style.textShadow = `0 0 .8cqw ${JC[e.result]}`;
                const dx = ((Math.random() - .5) * 8).toFixed(2); z.appendChild(d);
                d.animate(st === 'bounce' ? [{ transform: `translate(calc(-50% + ${dx}cqw),-50%) scale(.3) rotate(-12deg)`, opacity: 0 }, { transform: `translate(calc(-50% + ${dx}cqw),-50%) scale(1.25) rotate(4deg)`, opacity: 1, offset: .25 }, { transform: `translate(calc(-50% + ${dx}cqw),-50%) scale(1) rotate(0)`, opacity: 1, offset: .5 }, { transform: `translate(calc(-50% + ${dx}cqw),-50%) scale(.95)`, opacity: 0 }]
                    : [{ transform: `translate(calc(-50% + ${dx}cqw),0)`, opacity: 0 }, { transform: `translate(calc(-50% + ${dx}cqw),-60%)`, opacity: 1, offset: .2 }, { transform: `translate(calc(-50% + ${dx}cqw),-160%)`, opacity: 0 }], { duration: 750, easing: 'ease-out' }).onfinish = () => d.remove(); } };
    };
    B.el = (el) => {
        el.classList.add('cx'); el.innerHTML = '<div class="elbig"></div>'; const b = el.firstChild; let lastT = -1;
        return (S) => { const o = S.recent[0]; if (!o || o.t === lastT || S.t - o.t > 200 || Math.abs(o.off) <= w[300]) return; lastT = o.t; const early = o.off < 0; b.textContent = early ? 'EARLY' : 'LATE'; b.style.color = early ? '#93c5fd' : '#fdba74'; b.style.textShadow = `0 0 1cqw ${early ? '#60a5fa' : '#fb923c'}`;
            b.animate([{ opacity: 0, transform: 'scale(1.4)', letterSpacing: '.8cqw' }, { opacity: 1, transform: 'scale(1)', letterSpacing: '.3cqw', offset: .2 }, { opacity: 0, transform: 'scale(.96)' }], { duration: 650, easing: 'ease-out', fill: 'forwards' }); };
    };
    B.tbpm = (el, st) => {
        const near = (arr, t) => { let lo = 0, hi = arr.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (arr[m].t <= t) { r = m; lo = m + 1; } else hi = m - 1; } return r; };
        if (st === 'num') { el.classList.add('card'); el.style.cssText += ';padding:.45cqw .9cqw;text-align:right'; el.innerHTML = `<div class="lbl">Tap BPM</div><div class="tn" style="font-size:1.9cqw;font-weight:800;line-height:1.1"><span class="v">0</span></div><div class="dim tn" style="font-size:.7cqw">${L('譜面')} <b class="m" style="color:#fca5a5">0</b></div>`;
            const v = el.querySelector('.v'), m = el.querySelector('.m'); let shown = 0; return (S) => { const i = near(tapBpm, S.t), j = near(mapBpm, S.t); const tv = i >= 0 && S.t - tapBpm[i].t < 1000 ? tapBpm[i].v : 0; shown = ease(shown, tv, S.dt, 150, S.jumped); v.textContent = Math.round(shown); m.textContent = j >= 0 && S.t - mapBpm[j].t < 1000 ? Math.round(mapBpm[j].v) : 0; }; }
        el.classList.add('card'); el.style.cssText += ';padding:.45cqw .6cqw'; el.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:baseline;gap:1cqw"><span class="lbl">Tap BPM</span><span class="tn" style="font-size:.95cqw;font-weight:800"><span class="v" style="color:#86efac">0</span> <span class="dim" style="font-size:.65cqw">/ <span class="m" style="color:#fca5a5">0</span></span></span></div><canvas style="width:13cqw;height:4.5cqw;display:block;margin-top:.2cqw"></canvas>`;
        const cv = el.querySelector('canvas'), v = el.querySelector('.v'), m = el.querySelector('.m');
        return (S) => { const [x, W, H] = fitCanvas(cv);
            const WIN = 8000, a = S.t - WIN; const seg = (arr) => arr.filter((p) => p.t > a - 500 && p.t <= S.t); const tp = seg(tapBpm), mp = seg(mapBpm); const mx = Math.max(200, ...tp.map((p) => p.v), ...mp.map((p) => p.v)) * 1.1;
            const line = (arr, col) => { if (arr.length < 2) return; x.beginPath(); arr.forEach((p, k) => { const px = ((p.t - a) / WIN) * W, py = H - (p.v / mx) * H; k ? x.lineTo(px, py) : x.moveTo(px, py); }); x.strokeStyle = col; x.lineWidth = 1.6; x.stroke(); };
            line(mp, '#f87171'); line(tp, '#86efac'); v.textContent = tp.length && S.t - tp[tp.length - 1].t < 1000 ? Math.round(tp[tp.length - 1].v) : 0; m.textContent = mp.length && S.t - mp[mp.length - 1].t < 1000 ? Math.round(mp[mp.length - 1].v) : 0; };
    };
    B.diff = (el, st) => {
        el.classList.add('card'); el.style.cssText += ';padding:.4cqw .8cqw;min-width:11cqw'; el.innerHTML = `<div class="lbl who"></div><div class="tn v" style="font-size:1.5cqw;font-weight:800"></div>`; const who = el.querySelector('.who'), v = el.querySelector('.v'); let shown = 0;
        return (S) => { const tgt = st === 'first' ? board[0] : board[S.pos - 1]; if (!tgt || (st === 'first' && S.pos === 0)) { who.textContent = L('目前第一'); v.textContent = '👑'; return; } const d = S.score - tgt.score; shown = ease(shown, d, S.dt, 120, S.jumped);
            who.textContent = L('對 #{0} {1}', st === 'first' ? 1 : S.pos, tgt.name); v.textContent = `${shown < 0 ? '−' : '+'}${Math.abs(Math.round(shown)).toLocaleString()}`; v.style.color = shown < 0 ? '#fca5a5' : '#86efac'; };
    };
    B.fc = (el, st) => {
        if (st === 'tag') { el.classList.add('cx'); el.innerHTML = `<span class="tag">${L('FC 中')}</span>`; const tg = el.firstChild; return (S) => { tg.classList.toggle('broke', S.broke); tg.textContent = S.broke ? L('最大 {0}x', S.best) : L('FC 中'); }; }
        el.classList.add('cx'); el.innerHTML = `<div class="fcbig">${'FULL COMBO'.split('').map((c) => `<span>${c === ' ' ? '&nbsp;' : c}</span>`).join('')}</div>`; const spans = [...el.querySelectorAll('span')]; let was = null;
        return (S) => { if (S.broke === was) return; const first = was === null; was = S.broke;
            spans.forEach((s) => s.getAnimations().forEach((a) => a.cancel()));
            if (S.broke && !first && !S.jumped) spans.forEach((s) => { s.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${((Math.random() - .5) * 6).toFixed(2)}cqw, ${(6 + Math.random() * 6).toFixed(2)}cqw) rotate(${((Math.random() - .5) * 120).toFixed(0)}deg)`, opacity: 0 }], { duration: 900 + Math.random() * 300, easing: 'cubic-bezier(.4,0,.8,.6)', fill: 'forwards' }); });
            else spans.forEach((s) => { s.style.opacity = S.broke ? '0' : '1'; }); };
    };
    B.mile = (el) => {
        el.classList.add('cx'); el.innerHTML = '<div class="mile tn" style="opacity:0"></div>'; const m = el.firstChild; let last = 0;
        return (S) => { const step = Math.floor(S.combo / 100); if (step > last && !S.jumped && S.combo >= 100) { m.textContent = `${step * 100}`; m.animate([{ opacity: 0, transform: 'scale(.7)' }, { opacity: .95, transform: 'scale(1.05)', offset: .2 }, { opacity: 0, transform: 'scale(1.35)' }], { duration: 900, easing: 'ease-out' }); } last = step; };
    };
    const MOD_NAME = { NF: 'No Fail', EZ: 'Easy', TD: 'Touch Device', HD: 'Hidden', HR: 'Hard Rock', SD: 'Sudden Death', DT: 'Double Time', RX: 'Relax', HT: 'Half Time', NC: 'Nightcore', FL: 'Flashlight',
        AT: 'Autoplay', SO: 'Spun Out', AP: 'Autopilot', PF: 'Perfect', FI: 'Fade In', RD: 'Random', CN: 'Cinema', TP: 'Target', V2: 'Score V2', MR: 'Mirror', CL: 'Classic' };
    // lazer's colour groups: easier green, harder red, automation purple, conversion blue, fun pink
    const modGroup = (m) => (/^(EZ|NF|HT)$/.test(m) ? '#a3e635' : /^(HR|SD|PF|DT|NC|HD|FL|FI)$/.test(m) ? '#ff6b6b' : /^(RX|AP|AT|SO|CN)$/.test(m) ? '#c084fc' : /^(MR|RD|TP|\dK)$/.test(m) ? '#60a5fa' : '#f9a8d4');
    const modIconCache = {};
    // the visitor's skin's selection-mod-* (a blank file hides it), else osu!stable's default icon
    const modIcon = (m) => {
        if (m in modIconCache) return modIconCache[m];
        const file = window.replaySkin && window.replaySkin.HUD_MOD_FILE && window.replaySkin.HUD_MOD_FILE[m];
        const own = file && view.hudSkin && view.hudSkin.mods && view.hudSkin.mods[file];
        let src = null;
        if (own && own.blank) src = '';
        else if (own && own.bmp) { const c = document.createElement('canvas'); c.width = own.bmp.width; c.height = own.bmp.height; c.getContext('2d').drawImage(own.bmp, 0, 0); src = c.toDataURL(); }
        else if (file) src = `assets/osu-resources/mods-stable/hd/selection-mod-${file}.webp`; // three times the size: this HUD shows them large
        return (modIconCache[m] = src);
    };
    B.mods = (el, st, it) => {
        let mods = (modsText.match(/[A-Z][A-Z0-9]/g) || []).filter((m) => m !== 'NM');
        if (it && it.demo && mods.length < 3) mods = ['HD', 'HR', 'DT', 'FL'];
        if (!mods.length) mods = ['NM'];
        const img = (m, h) => { const src = modIcon(m); return src === '' ? '' : src ? `<img src="${src}" style="height:${h}cqw;display:block" alt="${m}">` : `<span class="chip">${m}</span>`; };
        if (st === 'fan') { el.innerHTML = `<div class="mfan">${mods.map((m, k) => `<i style="--k:${k};--n:${mods.length}">${img(m, 3.4)}</i>`).join('')}</div>`; return () => {}; }
        if (st === 'name') { el.classList.add('card'); el.style.cssText += ';padding:.45cqw .8cqw'; el.innerHTML = `<div class="mname">${mods.map((m) => `<div>${img(m, 2)}<b>${MOD_NAME[m] || m}</b></div>`).join('')}</div>`; return () => {}; }
        if (st === 'color') { el.innerHTML = `<div class="mcol2">${mods.map((m) => `<span style="--c:${modGroup(m)}"><b>${m}</b>${MOD_NAME[m] || ''}</span>`).join('')}</div>`; return () => {}; }
        if (st === 'text') { el.innerHTML = mods.map((m) => `<span class="chip">${m}</span>`).join(''); return () => {}; }
        el.innerHTML = `<div style="display:flex;gap:.3cqw;align-items:center">${mods.map((m) => img(m, 3)).join('')}</div>`; return () => {};
    };
    const FONTS = [['', L('跟版面一樣')], ['sans', L('預設')], ['rubik', L('Rubik 粗圓')], ['comfortaa', L('Comfortaa 圓體')], ['quicksand', 'Quicksand'], ['robotomono', L('Roboto 等寬')], ['mono', L('等寬')], ['serif', L('襯線')], ['round', L('圓潤')]];
    const FONT_CSS = { sans: '"Segoe UI", system-ui, sans-serif', mono: '"Cascadia Mono", Consolas, monospace', serif: 'Georgia, "Times New Roman", serif', round: '"Trebuchet MS", "Arial Rounded MT Bold", sans-serif', rubik: 'Rubik, "Segoe UI", sans-serif', comfortaa: 'Comfortaa, "Segoe UI", sans-serif', quicksand: 'Quicksand, "Segoe UI", sans-serif', robotomono: '"Roboto Mono", Consolas, monospace', chakra: '"Chakra Petch", "Segoe UI", sans-serif', barlow: '"Barlow Condensed", "Segoe UI", sans-serif', outfit: 'Outfit, "Segoe UI", sans-serif', silkscreen: 'Silkscreen, "Segoe UI", sans-serif', inter: 'Inter, "Segoe UI", sans-serif', bangers: 'Bangers, "Segoe UI", sans-serif', mincho: '"Zen Old Mincho", "Yu Mincho", serif', rajdhani: 'Rajdhani, "Segoe UI", sans-serif', vt323: 'VT323, Consolas, monospace', righteous: 'Righteous, "Segoe UI", sans-serif' };
    const TFX = [['none', L('不動')], ['beat', L('跟拍子脈動')], ['glow', L('呼吸發光')], ['rainbow', L('彩虹變色')], ['float', L('上下漂浮')], ['wave', L('逐字波浪')], ['type', L('打字機')], ['scroll', L('跑馬燈')], ['kiai', L('kiai 時跳動')]];
    B.text = (el, st, it) => {
        const o = it || {}, size = o.tsize || 1.1, col = o.tcol || '', fx = o.tfx || 'none';
        if (st === 'card') { el.classList.add('card'); el.style.padding = '.45cqw .9cqw'; }
        if (st === 'banner') { el.style.cssText += ';padding:.35cqw 1.4cqw;background:linear-gradient(90deg,transparent,rgba(var(--acc-a),.55) 15%,rgba(var(--acc-a),.55) 85%,transparent)'; }
        const look = { plain: 'text-shadow:0 0 .6cqw rgba(0,0,0,.8)', outline: `-webkit-text-stroke:${(size * .06).toFixed(3)}cqw ${col ? 'rgba(0,0,0,.85)' : 'var(--acc)'};paint-order:stroke fill;text-shadow:0 .1cqw .4cqw rgba(0,0,0,.6)`,
            neon: `text-shadow:0 0 .3cqw ${col || 'var(--acc)'},0 0 .9cqw ${col || 'var(--acc)'},0 0 1.8cqw ${col || 'var(--acc)'}`, banner: 'text-shadow:0 .1cqw .3cqw rgba(0,0,0,.5)' }[st] || '';
        el.innerHTML = `<div class="tx" style="font-size:${size}cqw;font-weight:${o.tbold === false ? 400 : 800};${o.tital ? 'font-style:italic;' : ''}${col ? `color:${col};` : st === 'neon' ? 'color:#fff;' : ''}${o.tfont ? `font-family:${FONT_CSS[o.tfont]};` : ''}${look};white-space:pre"></div>`;
        const d = el.firstChild; let lastTx = null, spans = [];
        if (fx === 'scroll') { el.style.cssText += `;width:${Math.max(6, size * 9)}cqw;overflow:hidden`; d.style.display = 'inline-block'; }
        return (S) => {
            const tx = o.text != null ? o.text : L('加油！');
            if (tx !== lastTx) { lastTx = tx; if (fx === 'wave') { d.innerHTML = [...tx].map((c) => `<span style="display:inline-block">${c === ' ' ? '&nbsp;' : escH(c)}</span>`).join(''); spans = [...d.children]; } else d.textContent = tx; }
            const now = nowMs();
            if (fx === 'beat') d.style.transform = `scale(${(1 + S.pulse * S.pw * .1).toFixed(3)})`;
            else if (fx === 'kiai') d.style.transform = S.kiai ? `scale(${(1 + S.pulse * .14).toFixed(3)}) rotate(${(Math.sin(now / 90) * S.pulse * 2).toFixed(2)}deg)` : '';
            else if (fx === 'glow') d.style.filter = `drop-shadow(0 0 ${(.2 + .6 * (.5 + .5 * Math.sin(now / 500))).toFixed(2)}cqw ${col || 'rgb(var(--acc-a))'})`;
            else if (fx === 'rainbow') d.style.color = `hsl(${(now / 15) % 360} 90% 70%)`;
            else if (fx === 'float') d.style.transform = `translateY(${(Math.sin(now / 650) * .3).toFixed(3)}cqw)`;
            else if (fx === 'wave') spans.forEach((sp, k) => { sp.style.transform = `translateY(${(Math.sin(now / 220 - k * .55) * .25 * size).toFixed(3)}cqw)`; });
            else if (fx === 'type') { const n = Math.floor(now / 110) % (tx.length + 14); d.textContent = tx.slice(0, Math.min(tx.length, n)) + (n <= tx.length && Math.floor(now / 400) % 2 ? '▏' : ''); }
            else if (fx === 'scroll') { const W = el.clientWidth || 1, w2 = d.offsetWidth || 1, span = W + w2; d.style.transform = `translateX(${W - ((now / 12) % span)}px)`; }
        };
    };
    // ---------- tosu-like styles: our own drawings of the ideas in tosu's counter list ----------
    const bmInfo = ctx.bm || {};
    const starRating = Number(bmInfo.difficulty_rating) || null;
    const comboTotal = (() => { if (bmInfo.max_combo) return bmInfo.max_combo; let c = 0; for (const e of ev) { if (typeof e.combo === 'number') c += e.combo; else if (e.combo === 'break') c += 1; } return c; })();
    const sbCum = []; { let n = 0; for (const e of ev) { if (!e.count && e.combo === 'break') n++; sbCum.push(n); } }
    const accDeltaAt = []; { let prev = 1; for (const e of ev) { accDeltaAt.push(e.count ? e.accAfter - prev : 0); if (e.count) prev = e.accAfter; } }
    const keyBpm = (k, t) => { const a = P.keyPress[k] || []; let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] <= t) lo = m + 1; else hi = m; } if (lo < 2 || t - a[lo - 1] > 1000) return 0; const j = Math.max(0, lo - 5); const iv = (a[lo - 1] - a[j]) / (lo - 1 - j); return iv > 0 ? Math.round((15000 / iv) * rate) : 0; };
    const ppHist = [];
    const ppFinal = () => (fcPp.vals ? fcPp.vals[fcPp.vals.length - 1] : null);
    // the map's own background, sharp and blurred, for the panels
    let BG = coverVar, BGB = coverVar;
    try {
        const im = view.bg;
        if (im) {
            const c = document.createElement('canvas'); c.width = 640; c.height = Math.round((640 * im.height) / im.width);
            c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); BG = `url(${c.toDataURL('image/jpeg', .85)})`;
            const b = document.createElement('canvas'); b.width = 320; b.height = Math.round(c.height / 2); const bx = b.getContext('2d');
            bx.filter = 'blur(5px) saturate(1.15)'; bx.drawImage(c, -8, -8, b.width + 16, b.height + 16); BGB = `url(${b.toDataURL('image/jpeg', .85)})`;
        }
    } catch { /* keep the cover */ }
    // the video's picture can't load osu!'s own cover (no permission for other sites): the map's background instead
    if (VIDEO && BG.startsWith('url(data:')) coverVar = BG;
    if (!document.getElementById('hd-fonts')) { const l = document.createElement('link'); l.id = 'hd-fonts'; l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=Comfortaa:wght@500;700&family=Quicksand:wght@500;700&family=Roboto+Mono:wght@500;700&family=Rubik:wght@500;700;800&family=Chakra+Petch:wght@500;600;700&family=Barlow+Condensed:ital,wght@0,600;0,800;1,700;1,800&family=Outfit:wght@400;600;800&family=Silkscreen:wght@400;700&family=Inter:wght@300;500;700&family=Bangers&family=Zen+Old+Mincho:wght@700&family=Rajdhani:wght@500;700&family=VT323&family=Righteous&display=swap'; document.head.appendChild(l); }
    const TC = { 300: '#5ec8ff', 100: '#7ee35d', 50: '#b38cff', MISS: '#ff5a63' };
    const SC = { CS: '#9aa233', AR: '#3aa356', OD: '#2a9db5', HP: '#c43a6b' };
    const title = `${meta.Artist || ''} - ${meta.Title || ''}`;
    const mono = '"Roboto Mono", "Cascadia Mono", Consolas, monospace';
    const rankTxt = (r) => (silver && (r === 'SS' || r === 'S') ? r + 'H' : r);
    const marquee = (box) => requestAnimationFrame(() => box.querySelectorAll('.mqx').forEach((b) => { if (b.scrollWidth > b.parentElement.clientWidth + 2) b.classList.add('mq'); }));
    const countsHtml = (cls) => K3.map((k) => `<div class="${cls}" style="--c:${TC[k] || JCOL(k)}"><b class="tn" data-k="${k}">0</b><i></i></div>`).join('');
    const setCounts = (el, c) => el.querySelectorAll('[data-k]').forEach((b) => { const v = String(c[b.dataset.k] ?? 0); if (b.textContent !== v) { b.textContent = v; } });
    const whoNums = (() => { const m = whoStats.match(/([\d,]+)\s*pp/i), r = whoStats.match(/#([\d,]+)/g) || []; return { pp: m ? m[1] : '', rank: r[0] || '', country: r[1] || '' }; })();
    const ringSvg = (cls) => `<svg viewBox="0 0 40 40" class="${cls}" style="transform:rotate(-90deg)"><circle cx="20" cy="20" r="17" fill="none" stroke="rgba(255,255,255,.15)" stroke-width="3"/><circle class="arc" cx="20" cy="20" r="17" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-dasharray="106.8" stroke-dashoffset="106.8"/></svg>`;
    css += `
    .u { font-weight: 700; }
    .mqx { display: inline-block; white-space: nowrap; }
    .mqx.mq { animation: hdmq2 10s linear infinite; padding-right: 3cqw; }
    @keyframes hdmq2 { 0%, 15% { transform: translateX(0); } 85%, 100% { transform: translateX(calc(-100% + var(--mqw, 20cqw))); } }
    .tstrip { display: flex; align-items: center; gap: 1.6cqw; padding: .55cqw 1.4cqw .8cqw; position: relative; overflow: hidden; border-radius: .7cqw; }
    .tstrip.box { border: .16cqw solid #fff; border-radius: .3cqw; background: rgba(28,28,30,.92); gap: 3cqw; padding: .7cqw 1.4cqw 1cqw; }
    .tstrip .rk { font-size: 2.6cqw; font-weight: 900; width: 0; overflow: hidden; opacity: 0; transition: width .5s, opacity .5s, margin .5s; -webkit-background-clip: text; background-clip: text; color: transparent; line-height: 1; margin-right: -1.6cqw; }
    .tstrip .rk.on { width: 2.6cqw; opacity: 1; margin-right: 0; }
    .ppn { white-space: nowrap; line-height: 1; } .ppn b { font-size: 2.3cqw; font-weight: 800; } .ppn small { font-size: 1.6cqw; font-weight: 700; color: var(--acc); }
    .cts { display: flex; gap: 1.5cqw; } .ct { display: grid; justify-items: center; gap: .3cqw; min-width: 2.2cqw; } .ct b { font-size: 1.4cqw; font-weight: 700; line-height: 1; } .ct i { display: block; width: 1.5cqw; height: .24cqw; border-radius: .2cqw; background: var(--c); }
    .box .ct { min-width: 4.5cqw; } .box .ct b { font-size: 2cqw; } .box .ct i { width: 4.5cqw; height: .32cqw; }
    .tstrip .prog { position: absolute; left: 0; bottom: 0; height: .24cqw; background: var(--acc); transition: width .3s linear; }
    .tpill { display: flex; align-items: center; gap: 1.1cqw; padding: .55cqw .6cqw .55cqw 1.8cqw; border-radius: 4cqw; box-shadow: inset 0 0 0 .15cqw rgba(255,255,255,.22), 0 .3cqw 1cqw rgba(0,0,0,.4); }
    .tpill .ppn { margin-right: 1.4cqw; } .tpill .ppn small { color: #fff; font-size: 2cqw; font-weight: 500; } .tpill .ppn b { font-weight: 500; }
    .sq { min-width: 3.1cqw; height: 3.1cqw; padding: 0 .5cqw; border-radius: .6cqw; display: grid; place-items: center; font-size: 1.7cqw; font-weight: 600; background: color-mix(in srgb, var(--c) 42%, rgba(30,30,30,.55)); box-shadow: inset 0 -.2cqw 0 rgba(0,0,0,.25); }
    .tbgp { display: flex; align-items: center; gap: 1cqw; width: 30cqw; padding: .8cqw 1.6cqw .8cqw 1.2cqw; border-radius: 5cqw; box-shadow: 0 .3cqw 1.2cqw rgba(0,0,0,.45); }
    .tbgp .seg { display: flex; border-radius: 2cqw; overflow: hidden; } .tbgp .seg span { min-width: 3cqw; padding: .35cqw .8cqw; text-align: center; font-size: 1.5cqw; font-weight: 700; background: var(--c); }
    .tbgp .ppn { margin-left: auto; } .tbgp .ppn b { font-size: 2.7cqw; font-weight: 500; } .tbgp .ppn small { color: #fff; font-size: 2.3cqw; font-weight: 500; }
    .tgraph { padding: .5cqw .7cqw; } .tgraph canvas { width: 20cqw; height: 7cqw; display: block; margin-top: .2cqw; }
    .tmono { font-family: ${mono}; text-align: right; text-shadow: 0 .15cqw .5cqw rgba(0,0,0,.7); line-height: 1.1; }
    .tmono .l1 { font-size: 2.8cqw; font-weight: 700; } .tmono .l1 b { margin-left: 1cqw; font-size: 3.2cqw; } .tmono .l2 { font-size: 2cqw; font-weight: 700; } .tmono .l2 span + span { font-size: 1.5cqw; opacity: .75; }
    .tund { display: flex; gap: 1.6cqw; padding: .6cqw 1.3cqw .7cqw; } .tund .ct b { font-size: 1.7cqw; } .tund .ct i { width: 2.6cqw; height: .3cqw; }
    .txu { display: flex; gap: 2.2cqw; font-size: 1.9cqw; font-weight: 700; text-shadow: 0 .1cqw .4cqw rgba(0,0,0,.7); white-space: nowrap; } .txu small { font-size: 1.05cqw; font-weight: 600; margin-left: .1cqw; }
    .tmc { font-family: ${mono}; font-size: 2.4cqw; font-weight: 700; display: flex; gap: 1.6cqw; text-shadow: 0 .1cqw .4cqw rgba(0,0,0,.7); }
    .tlist { display: grid; grid-template-columns: auto auto; gap: .1cqw 2.4cqw; font-size: 1cqw; text-shadow: 0 .1cqw .3cqw #000; } .tlist b { text-align: right; font-weight: 500; } .tlist .gap { height: .6cqw; grid-column: 1 / 3; }
    .tban { display: flex; align-items: center; gap: 1cqw; width: 32cqw; padding: .55cqw .55cqw .55cqw 1cqw; border-radius: .6cqw; overflow: hidden; --mqw: 18cqw; }
    .tban .tt { flex: 1; min-width: 0; overflow: hidden; line-height: 1.2; } .tban .tt b { font-size: 1.35cqw; } .tban .tt span { font-size: 1.05cqw; font-weight: 700; }
    .chips { display: flex; gap: .3cqw; } .chip2 { width: 3cqw; height: 3.3cqw; border-radius: .35cqw; display: grid; place-items: center; align-content: center; line-height: 1.05; font-weight: 800; background: var(--c); }
    .chip2 small { font-size: .85cqw; } .chip2 b { font-size: 1.3cqw; }
    .tlab { width: 34cqw; padding: .7cqw 1.2cqw .8cqw; border-radius: .2cqw; overflow: hidden; --mqw: 31cqw; }
    .tlab .tt { overflow: hidden; } .tlab .tt b { font-size: 1.5cqw; font-weight: 800; }
    .tlab .row2 { display: flex; gap: 1.2cqw; margin-top: .5cqw; } .tlab .row2 span { font-size: 1cqw; font-weight: 700; padding-bottom: .25cqw; border-bottom: .3cqw solid var(--c); min-width: 4.5cqw; text-align: center; }
    .tmp { display: flex; align-items: center; background: #f4f4f6; color: #222; border-radius: 3cqw; padding: .25cqw; width: 44cqw; box-shadow: 0 .3cqw 1cqw rgba(0,0,0,.35); }
    .tmp .side { font-size: .72cqw; padding: 0 1.2cqw; line-height: 1.5; white-space: nowrap; } .tmp .side b { font-weight: 700; }
    .tmp .mid { flex: 1; min-width: 0; border-radius: 2.6cqw; color: #fff; text-align: center; padding: .6cqw 1cqw; } .tmp .mid b { font-size: 1.05cqw; display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .tmp .mid span { font-size: .68cqw; opacity: .85; }
    .tmo { width: 30cqw; height: 13cqw; border-radius: 1cqw; position: relative; overflow: hidden; display: grid; place-content: center; text-align: center; padding: 0 2cqw; box-shadow: 0 .3cqw 1.2cqw rgba(0,0,0,.45); }
    .tmo .bar { position: absolute; left: 0; top: 0; height: .35cqw; background: #facc15; border-radius: 0 .3cqw .3cqw 0; box-shadow: 0 0 .6cqw #facc15; }
    .tmo .t { font-size: 1.6cqw; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 26cqw; } .tmo .d { font-size: 1cqw; letter-spacing: .05cqw; opacity: .9; }
    .tmo .sts { position: absolute; left: 0; right: 0; bottom: .8cqw; display: flex; justify-content: center; gap: .5cqw; } .tmo .sts span { font-size: .7cqw; background: rgba(0,0,0,.45); border-radius: .4cqw; padding: .25cqw .6cqw; }
    .tls { width: 30cqw; border-radius: .6cqw; overflow: hidden; position: relative; box-shadow: 0 .3cqw 1.2cqw rgba(0,0,0,.45); }
    .tls .hd { text-align: center; padding: .6cqw 1cqw 0; line-height: 1.2; } .tls .hd b { font-size: 1.25cqw; display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .tls .hd span { font-size: .65cqw; opacity: .85; }
    .tls svg { display: block; width: 100%; height: 7cqw; } .tls .side { position: absolute; right: .8cqw; top: 3.2cqw; font-size: .72cqw; line-height: 1.35; text-align: right; background: rgba(0,0,0,.35); padding: .3cqw .5cqw; border-radius: .3cqw; }
    .tls .side b { margin-left: .5cqw; } .tls .foot { display: flex; align-items: center; height: 2cqw; font-size: .9cqw; font-weight: 700; }
    .tls .foot span { flex: 1; text-align: center; height: 100%; display: grid; place-items: center; } .tls .foot .pp { flex: 1.2; background: rgba(0,0,0,.55); }
    .tatd { display: flex; gap: 1cqw; align-items: center; font-family: ${mono}; text-shadow: 0 .1cqw .4cqw #000; }
    .tatd .ring { position: relative; width: 3.6cqw; height: 3.6cqw; color: #fff; flex: none; } .tatd .ring svg { width: 100%; height: 100%; } .tatd .ring span { position: absolute; inset: 0; display: grid; place-items: center; font-size: .75cqw; font-weight: 700; }
    .tatd b { font-size: 1.35cqw; display: block; } .tatd .a { font-size: .85cqw; opacity: .85; } .tatd .dtag { display: inline-block; font-size: .6cqw; font-weight: 700; color: #111; background: #fff; padding: .05cqw .45cqw; border-radius: .15cqw; margin-top: .35cqw; letter-spacing: .08cqw; text-transform: uppercase; }
    .thi { padding: .7cqw .9cqw; } .thi .ur2 { font-size: 2cqw; font-weight: 500; line-height: 1; } .thi .lb { font-size: .85cqw; opacity: .8; }
    .thi canvas { width: 22cqw; height: 7cqw; display: block; margin-top: .3cqw; }
    .tvis { display: grid; justify-items: center; gap: .4cqw; } .tvis .tks2 { position: relative; width: 22cqw; height: 1.4cqw; } .tvis .tks2 i { position: absolute; top: 0; bottom: 0; width: .25cqw; }
    .tvis .rb { position: relative; display: flex; width: 22cqw; height: .9cqw; } .tvis .rb span { flex: 1; } .tvis .rb .mk { position: absolute; top: -.45cqw; width: .25cqw; height: 1.8cqw; background: #fff; margin-left: -.12cqw; }
    .tvis .chev { position: absolute; top: 1.5cqw; font-size: 1.3cqw; color: #fff; margin-left: -.5cqw; line-height: 1; } .tvis .cnt { display: flex; gap: .9cqw; font-size: 1.45cqw; font-weight: 800; text-shadow: 0 .1cqw .3cqw #000; }
    .tstack { position: relative; width: 24cqw; height: 4cqw; } .tstack .bars i { position: absolute; top: 1.6cqw; height: 2.2cqw; width: .55cqw; margin-left: -.27cqw; }
    .tstack .mid2 { position: absolute; left: 50%; top: 1.3cqw; width: .2cqw; height: 2.8cqw; background: #ef4444; margin-left: -.1cqw; } .tstack .tri { position: absolute; top: 0; margin-left: -.75cqw; border: .75cqw solid transparent; border-top: 1.1cqw solid var(--acc); transition: left .3s; }
    .tglow { display: grid; justify-items: center; } .tglow .ur3 { font-size: 1.8cqw; font-weight: 700; text-shadow: 0 .1cqw .4cqw #000; } .tglow .ch { font-size: 1.2cqw; height: 1.1cqw; line-height: .6; position: relative; width: 22cqw; } .tglow .ch span { position: absolute; margin-left: -.45cqw; transition: left .3s; }
    .tglow .bz { position: relative; width: 22cqw; height: 2.4cqw; } .tglow .bz .z { position: absolute; top: 1cqw; height: .38cqw; border-radius: .3cqw; } .tglow .bz .tk { position: absolute; top: 0; height: 2.4cqw; width: .32cqw; margin-left: -.16cqw; border-radius: .1cqw; }
    .tms { text-align: center; font-weight: 800; letter-spacing: .3cqw; line-height: 1.05; text-shadow: 0 .1cqw .5cqw rgba(0,0,0,.6); } .tms .w1 { font-size: 3cqw; } .tms .w2 { font-size: 1.4cqw; letter-spacing: .1cqw; }
    .tkb .row3 { display: flex; align-items: center; gap: .5cqw; height: 2.6cqw; } .tkb .trail2 { position: relative; width: 12cqw; height: 2.2cqw; overflow: hidden; -webkit-mask-image: linear-gradient(90deg, transparent, #000 40%); }
    .tkb .trail2 i { position: absolute; top: .2cqw; bottom: .2cqw; border-radius: .25cqw; background: var(--kc); opacity: .75; } .tkb .n2 { min-width: 2.6cqw; height: 2.2cqw; display: grid; place-items: center; border-radius: .3cqw; font-size: 1.15cqw; font-weight: 700; background: color-mix(in srgb, var(--kc) 35%, transparent); }
    .tkb .lab { width: 2.2cqw; height: 2.2cqw; display: grid; place-items: center; border-radius: .3cqw; font-size: 1.1cqw; font-weight: 800; background: rgba(255,255,255,.85); color: #14101c; transition: background .06s; } .tkb .lab.down { background: var(--kc); }
    .tkb .bp { min-width: 6.4cqw; font-size: 1.6cqw; font-weight: 600; color: var(--kc); } .tkb .bp small { font-size: 1cqw; }
    .tkc .row3 { display: flex; align-items: center; gap: .6cqw; height: 2.2cqw; font-size: 1.1cqw; } .tkc .sqs { display: flex; gap: .35cqw; } .tkc .sqs i { width: 1.6cqw; height: 1.6cqw; border-radius: .25cqw; background: rgba(255,255,255,.08); }
    .aslots { display: grid; gap: .35cqw; min-width: 13cqw; } .aslots > div { display: flex; justify-content: space-between; align-items: baseline; gap: 1.2cqw; }
    .aslots b { font-weight: 700; font-size: 1.15cqw; } .aslots .as-now b { font-size: 1.7cqw; } .aslots .as-max b { color: #86efac; } .aslots .as-min b { color: #fca5a5; }
    .klane { display: flex; gap: .4cqw; } .klane .kl { min-width: 2.6cqw; padding: .45cqw .5cqw; border-radius: .35cqw; background: rgba(0,0,0,.45); border: .12cqw solid rgba(255,255,255,.18); display: grid; justify-items: center; gap: .1cqw; transition: background .06s; }
    .klane .kl b { font-size: 1.05cqw; font-weight: 700; } .klane .kl small { font-size: .7cqw; opacity: .7; } .klane .kl.down { background: var(--kc); color: #111; border-color: var(--kc); }
    .tkc .sqs i.on { background: rgba(255,255,255,.35); } .tkc .n3 { min-width: 1.6cqw; text-align: right; font-weight: 700; } .tkc .bar3 { width: .25cqw; height: 1.7cqw; background: rgba(255,255,255,.7); border-radius: .1cqw; }
    .tracc { width: 19cqw; padding: .7cqw 1cqw .6cqw; } .tracc .rk2 { text-align: center; font-size: 2.2cqw; font-weight: 600; line-height: 1.2; }
    .tracc .bar4 { position: relative; display: flex; height: .45cqw; margin-top: .4cqw; } .tracc .bar4 span { height: 100%; transition: flex-grow .3s; } .tracc .dl { position: absolute; top: .45cqw; height: .7cqw; transition: left .2s, width .2s; }
    .tracc .ax { display: flex; justify-content: space-between; font-size: .7cqw; opacity: .7; margin-top: .9cqw; } .tracc .ft { text-align: right; font-size: 1.05cqw; margin-top: .2cqw; } .tracc .ft span { opacity: .6; }
    .tuc { width: 26cqw; border-radius: .9cqw; overflow: hidden; box-shadow: 0 .3cqw 1.2cqw rgba(0,0,0,.45); } .tuc .top { display: flex; gap: .9cqw; align-items: center; padding: .8cqw; }
    .tuc .av { width: 5cqw; height: 5cqw; border-radius: .8cqw; background-size: cover; flex: none; box-shadow: 0 0 0 .15cqw rgba(255,255,255,.3); } .tuc .nm2 { font-size: 1.4cqw; font-weight: 800; } .tuc .tags { display: flex; gap: .35cqw; margin-top: .35cqw; align-items: center; }
    .tuc .tags span { font-size: .7cqw; font-weight: 800; padding: .1cqw .5cqw; border-radius: 1cqw; background: rgba(0,0,0,.4); } .tuc .hex { margin-left: auto; width: 3.4cqw; height: 3.4cqw; border-radius: 50%; display: grid; place-items: center; font-weight: 800; font-size: 1.1cqw; box-shadow: inset 0 0 0 .2cqw var(--acc); }
    .tuc .bot { display: flex; align-items: center; gap: 2cqw; padding: .55cqw 1cqw; background: rgba(12,16,40,.82); } .tuc .bot .gr { font-size: 1.6cqw; font-weight: 700; color: #7dd3fc; } .tuc .bot div { font-size: .7cqw; opacity: .85; } .tuc .bot div b { display: block; font-size: 1cqw; opacity: 1; }
    .tus { display: flex; gap: 1cqw; width: 30cqw; padding: .55cqw; border-radius: .5cqw; border: .2cqw solid rgba(255,255,255,.85); background: color-mix(in srgb, var(--acc) 45%, #1c2a44); position: relative; }
    .tus .av { width: 7cqw; height: 7cqw; border-radius: .4cqw; background-size: cover; flex: none; } .tus .nm2 { font-size: 2cqw; font-weight: 800; line-height: 1.1; } .tus .ln { font-size: 1.1cqw; font-weight: 600; line-height: 1.45; }
    .tus .big { position: absolute; right: 1cqw; bottom: .2cqw; font-size: 3.6cqw; font-weight: 800; opacity: .8; }
    .ttime { font-family: Rubik, "Segoe UI", sans-serif; font-weight: 800; font-size: 5cqw; line-height: 1; background: linear-gradient(180deg, #8fd3ff, #2563eb); -webkit-background-clip: text; background-clip: text; color: transparent; filter: drop-shadow(0 .15cqw .3cqw rgba(0,0,0,.5)); }
    .ttr { position: relative; width: 6cqw; height: 6cqw; color: var(--acc); } .ttr svg { width: 100%; height: 100%; } .ttr span { position: absolute; inset: 0; display: grid; place-items: center; font-size: 1.15cqw; font-weight: 800; color: #fff; }
    `;
    const TB = {};
    TB.pp = {
        strip: (el, st) => {
            el.innerHTML = `<div class="tstrip ${st === 'box' ? 'box' : 'card'}"><div class="rk"></div><div class="ppn"><b class="tn v">0</b><small>pp</small></div><div class="cts">${countsHtml('ct')}</div><i class="prog"></i></div>`;
            const v = el.querySelector('.v'), rk = el.querySelector('.rk'), prog = el.querySelector('.prog'), box = el.firstChild; let shown = 0, lastR = '';
            return (S) => {
                const n = S.counts[300] + S.counts[100] + S.counts[50] + S.counts.MISS;
                rk.classList.toggle('on', n > 0 && st !== 'box');
                if (S.rank !== lastR) { lastR = S.rank; rk.textContent = S.rank; rk.style.backgroundImage = rankBg(S.rank); }
                if (!n && ppFinal()) v.textContent = `SS: ${Math.round(ppFinal()).toLocaleString()}`;
                else { if (S.pp != null) shown = ease(shown, S.pp, S.dt, 200, S.jumped); v.textContent = Math.round(shown); }
                setCounts(box, S.raw); prog.style.width = `${S.prog * 100}%`;
            };
        },
        pill: (el) => {
            el.innerHTML = `<div class="tpill" style="background:linear-gradient(90deg,rgba(var(--acc-a),.55),rgba(var(--acc-a),.3)),${BG} center/cover"><div class="ppn"><b class="tn v">0</b><small>pp</small></div>${K3.map((k) => `<div class="sq tn" style="--c:${TC[k] || JCOL(k)}" data-k="${k}">0</div>`).join('')}</div>`;
            const v = el.querySelector('.v'); let shown = 0;
            return (S) => { if (S.pp != null) shown = ease(shown, S.pp, S.dt, 200, S.jumped); v.textContent = Math.round(shown); setCounts(el, S.raw); };
        },
        bgpill: (el) => {
            el.innerHTML = `<div class="tbgp" style="background:linear-gradient(90deg,rgba(0,0,0,.25),rgba(0,0,0,.5)),${BG} center/cover"><div class="seg">${K3.map((k, i) => `<span class="tn" data-k="${k}" style="--c:${k === 'MISS' ? '#f06a1d' : ['#3fae4a', '#8b3fd9', '#c08a1c'][i] || '#555'}">0</span>`).join('')}</div><div class="ppn"><b class="tn v">0</b><small>pp</small></div></div>`;
            const v = el.querySelector('.v'); let shown = 0;
            return (S) => { if (S.pp != null) shown = ease(shown, S.pp, S.dt, 200, S.jumped); v.textContent = shown.toFixed(1); setCounts(el, S.raw); };
        },
        graph: (el) => {
            el.classList.add('card', 'tgraph');
            el.innerHTML = `<div class="lbl">pp</div><div class="tn v" style="font-size:1.6cqw;font-weight:700;line-height:1.1">0</div><canvas></canvas>`;
            const v = el.querySelector('.v'), cv = el.querySelector('canvas');
            return (S) => {
                v.textContent = S.pp == null ? '–' : S.pp.toFixed(2);
                const [x, W, H] = fitCanvas(cv); const top = Math.max(10, (ppFinal() || 0) * 1.1, ...ppHist.map((p) => p.pp * 1.1));
                const X = (t) => ((t - t0) / (t1 - t0)) * W, Y = (p) => H - 2 - (p / top) * (H - 6);
                x.strokeStyle = 'rgba(255,255,255,.08)'; for (let k = 1; k < 4; k++) { x.beginPath(); x.moveTo(0, (H * k) / 4); x.lineTo(W, (H * k) / 4); x.stroke(); }
                const acc = getComputedStyle(root).getPropertyValue('--acc');
                if (ppHist.length > 1) { const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, acc); g.addColorStop(1, 'transparent');
                    x.beginPath(); x.moveTo(X(ppHist[0].t), H); for (const p of ppHist) x.lineTo(X(p.t), Y(p.pp)); x.lineTo(X(ppHist[ppHist.length - 1].t), H); x.closePath(); x.globalAlpha = .45; x.fillStyle = g; x.fill(); x.globalAlpha = 1;
                    x.beginPath(); ppHist.forEach((p, k) => (k ? x.lineTo(X(p.t), Y(p.pp)) : x.moveTo(X(p.t), Y(p.pp)))); x.strokeStyle = acc; x.lineWidth = 1.6; x.stroke(); }
                if (S.fcPp != null) { x.setLineDash([4, 3]); x.strokeStyle = '#f9a8d4'; x.beginPath(); x.moveTo(0, Y(S.fcPp)); x.lineTo(W, Y(S.fcPp)); x.stroke(); x.setLineDash([]); x.fillStyle = '#f9a8d4'; x.font = `${H * .16}px Segoe UI`; x.fillText(`FC ${Math.round(S.fcPp)}`, W - H * .9, Y(S.fcPp) - 3); }
                x.fillStyle = '#ef4444'; x.fillRect(X(S.t), 0, 1.5, H);
            };
        },
    };
    TB.pp.box = TB.pp.strip;
    TB.acc = {
        mono: (el) => {
            el.innerHTML = `<div class="tmono"><div class="l1"><span class="tn a">100.00%</span><b class="r">SS</b></div><div class="l2"><span class="tn p">0pp</span><span>/<span class="m">0</span>pp</span></div></div>`;
            const a = el.querySelector('.a'), r = el.querySelector('.r'), p = el.querySelector('.p'), m = el.querySelector('.m'); let shown = 100, ps = 0;
            return (S) => { shown = ease(shown, S.acc, S.dt, 110, S.jumped); a.textContent = `${shown.toFixed(2)}%`; r.textContent = rankTxt(S.rank); if (S.pp != null) ps = ease(ps, S.pp, S.dt, 200, S.jumped); p.textContent = `${Math.round(ps)}pp`; m.textContent = ppFinal() ? Math.round(ppFinal()) : '–'; };
        },
        bar: (el) => {
            el.classList.add('card', 'tracc');
            el.innerHTML = `<div class="lbl" style="text-transform:none;letter-spacing:0;font-size:.85cqw">rank</div><div class="rk2"></div><div class="bar4">${['300', '100', '50', 'MISS'].map((k) => `<span data-b="${k}" style="background:${['#5ec8ff', '#f59e42', '#f2d24b', '#ff5a63'][['300', '100', '50', 'MISS'].indexOf(k)]};flex-grow:0"></span>`).join('')}<i class="dl"></i></div>
                <div class="ax"><span>−0.5%</span><span>0</span><span>+0.5%</span></div><div class="ft tn"><span class="pg"></span> &gt; <b class="ac"></b></div>`;
            const rk = el.querySelector('.rk2'), segs = [...el.querySelectorAll('[data-b]')], dl = el.querySelector('.dl'), pg = el.querySelector('.pg'), ac = el.querySelector('.ac'); let lastR = '';
            return (S) => {
                if (S.rank !== lastR) { lastR = S.rank; rk.textContent = S.rank; rk.style.color = { SS: '#fde68a', S: '#facc15', A: '#86efac', B: '#93c5fd', C: '#d8b4fe', D: '#fca5a5' }[S.rank]; }
                segs.forEach((s) => { s.style.flexGrow = S.counts[s.dataset.b]; });
                const d = Math.max(-1, Math.min(1, (S.accDelta * 100) / .5)); dl.style.left = `${50 + Math.min(0, d) * 50}%`; dl.style.width = `${Math.abs(d) * 50}%`; dl.style.background = d >= 0 ? '#86efac' : '#f87171';
                pg.textContent = `${(S.prog * 100).toFixed(2)}%`; ac.textContent = `${S.acc.toFixed(2)}%`;
            };
        },
    };
    TB.combo = {
        mono: (el) => { el.innerHTML = `<div class="tmc" style="gap:0;align-items:baseline"><b class="tn c" style="font-size:3cqw">0</b><span style="font-size:1.9cqw;opacity:.85">/${comboTotal} Combo</span></div>`; const c = el.querySelector('.c');
            return (S) => { c.textContent = S.combo; const bk = (S.t - S.breakAt) / 400; c.style.color = bk >= 0 && bk < 1 ? '#fca5a5' : ''; }; },
    };
    TB.judg = {
        underline: (el) => { el.innerHTML = `<div class="tund card">${countsHtml('ct')}</div>`; return (S) => setCounts(el, S.raw); },
        xunit: (el) => { el.innerHTML = `<div class="txu">${K3.map((k) => `<span><b class="tn" data-k="${k}">0</b><small style="color:${TC[k] || JCOL(k)}">x${k === 'MISS' ? 'Miss' : jlab(k)}</small></span>`).join('')}</div>`; return (S) => setCounts(el, S.raw); },
        mono: (el) => { el.innerHTML = `<div class="tmc">${K3.map((k, i) => `<span class="tn" data-k="${k}" style="color:${K3[i] === 'MISS' ? '#f87171' : ['#86efac', '#93a8ff', '#fbbf24'][i] || '#fff'}">0</span>`).join('')}<span><span class="tn sb">0</span>sb</span></div>`; const sb = el.querySelector('.sb');
            return (S) => { setCounts(el, S.raw); sb.textContent = S.sb; }; },
        list: (el) => {
            el.innerHTML = `<div class="tlist tn"><span>PP</span><b class="pp"></b><span>UR</span><b class="ur"></b><span>Ratio</span><b class="ra"></b><span>Max Combo</span><b class="mc"></b><i class="gap"></i>${JK.map((k) => `<span style="color:${TC[k] || JCOL(k)}">${k === 'MISS' ? 'Miss' : jlab(k)}</span><b data-k="${k}">0</b>`).join('')}</div>`;
            const q = (c) => el.querySelector(c);
            return (S) => { q('.pp').textContent = S.pp == null ? '–' : `${Math.round(S.pp)}pp`; q('.ur').textContent = S.ur.toFixed(2); q('.ra').textContent = S.counts[100] ? `${(S.counts[300] / S.counts[100]).toFixed(1)}:1` : '–'; q('.mc').textContent = S.best; el.querySelectorAll('[data-k]').forEach((b) => { b.textContent = S.raw[b.dataset.k] ?? 0; }); };
        },
    };
    // the map's numbers that matter in this mode: taiko has no CS / AR; mania's CS is its key count
    function statChips() {
        const all = MODE === 1 ? [['OD', map.od], ['HP', map.hp]] : MODE === 3 ? [['', map.cs != null ? `${map.cs}K` : null], ['OD', map.od], ['HP', map.hp]] : [['CS', map.cs], ['AR', map.ar], ['OD', map.od], ['HP', map.hp]];
        return all.filter(([, v]) => v != null);
    }
    TB.map = {
        banner: (el) => {
            el.innerHTML = `<div class="tban" style="background:linear-gradient(90deg,rgba(10,10,14,.78),rgba(10,10,14,.3)),${BG} center/cover"><div class="tt"><div><b class="mqx">${hx(title)}</b></div><div><span class="mqx">[${hx(meta.Version || '')}]</span></div></div><div class="chips">${statChips().map(([k, v]) => `<div class="chip2" style="--c:${SC[k]}"><small>${k}</small><b>${v}</b></div>`).join('')}</div></div>`;
            marquee(el); return () => {};
        },
        labels: (el) => {
            el.innerHTML = `<div class="tlab" style="background:linear-gradient(90deg,rgba(10,10,14,.7),rgba(10,10,14,.35)),${BG} center/cover"><div class="tt"><b class="mqx">${hx(title)}</b></div><div class="row2">${statChips().map(([k, v]) => `<span style="--c:${SC[k]}">${k}: ${v}</span>`).join('')}</div></div>`;
            marquee(el); return () => {};
        },
        pill: (el) => {
            el.innerHTML = `<div class="tmp"><div class="side">length <b class="tn">${fmt(t1 - t0)}</b><br>bpm <b class="tn bp">0</b></div><div class="mid" style="background:linear-gradient(rgba(0,0,0,.45),rgba(0,0,0,.45)),${BG} center/cover"><b>${hx(title)}</b><span>mapper ${hx(meta.Creator || '')} · difficulty ${hx(meta.Version || '')}</span></div><div class="side" style="text-align:right">CS ${map.cs} / AR ${map.ar} / OD ${map.od}<br>Star Rating <b>${starRating ? starRating.toFixed(2) : '–'}</b></div></div>`;
            const bp = el.querySelector('.bp'); return (S) => { bp.textContent = S.bpm; };
        },
        overlay: (el) => {
            el.innerHTML = `<div class="tmo" style="background:linear-gradient(rgba(0,0,0,.3),rgba(0,0,0,.55)),${BG} center/cover"><i class="bar"></i><div class="t">${hx(title)}</div><div class="d">${hx((meta.Version || '').toUpperCase())} ${modsText.replace(/[^A-Z0-9 ]/g, '').trim()}</div>
                <div class="sts">${statChips().map(([k, v]) => `<span>${k} ${v}</span>`).join('')}<span>BPM <b class="bp tn">0</b></span>${starRating ? `<span>SR ${starRating.toFixed(2)}</span>` : ''}</div></div>`;
            const bar = el.querySelector('.bar'), bp = el.querySelector('.bp'); return (S) => { bar.style.width = `${S.prog * 100}%`; bp.textContent = S.bpm; };
        },
        strain: (el) => {
            const sid = 's' + Math.random().toString(36).slice(2, 7);
            el.innerHTML = `<div class="tls" style="background:linear-gradient(rgba(10,10,16,.35),rgba(10,10,16,.7)),${BG} center/cover"><div class="hd"><b>${hx(title)}</b><span>mapper ${hx(meta.Creator || '')} · difficulty ${hx(meta.Version || '')}</span></div>
                <svg viewBox="0 0 400 60" preserveAspectRatio="none"><defs><clipPath id="c${sid}"><rect class="dr" x="0" y="0" width="0" height="60"/></clipPath></defs><path d="${curve}" fill="rgba(255,255,255,.22)"/><path d="${curve}" style="fill:var(--cc);opacity:.88" clip-path="url(#c${sid})"/></svg>
                <div class="side tn">${starRating ? `SR<b>${starRating.toFixed(2)}</b><br>` : ''}${statChips().map(([k, v]) => `${k}<b>${v}</b>`).join('<br>')}</div>
                <div class="foot tn"><span class="pp">0pp</span>${K3.map((k, i) => `<span data-k="${k}" style="background:${k === 'MISS' ? '#e8541c' : ['#3fae4a', '#8b3fd9', '#c08a1c'][i] || '#555'}">0</span>`).join('')}</div></div>`;
            const dr = el.querySelector('.dr'), pp = el.querySelector('.pp'); let shown = 0;
            return (S) => { dr.setAttribute('width', S.prog * 400); if (S.pp != null) shown = ease(shown, S.pp, S.dt, 200, S.jumped); pp.textContent = `${shown.toFixed(1)}pp`; setCounts(el, S.raw); };
        },
        mini: (el) => {
            el.innerHTML = `<div class="tatd"><div class="ring">${ringSvg('')}<span class="tn tt"></span></div><div><b>${hx((meta.Title || '').toUpperCase())}</b><div class="a">${hx(meta.Artist || '')} - ${hx(meta.Creator || '')}</div><div><span class="dtag">${hx(meta.Version || '')}</span> <span style="font-size:.75cqw">${modsText.replace(/[^A-Z0-9 ]/g, '').trim() ? '+ ' + modsText.replace(/[^A-Z0-9 ]/g, '').trim() : ''}</span></div></div></div>`;
            const arc = el.querySelector('.arc'), tt = el.querySelector('.tt');
            return (S) => { arc.setAttribute('stroke-dashoffset', (106.8 * (1 - S.prog)).toFixed(2)); tt.textContent = fmt(Math.max(0, S.t - t0)); };
        },
    };
    const hitsSoFar = (S) => offs.slice(0, S.nOff);
    TB.he = {
        hist: (el) => {
            el.classList.add('card', 'thi');
            el.innerHTML = `<div class="lb">unstable rate</div><div class="ur2 tn">0</div><canvas></canvas>`; const ur = el.querySelector('.ur2'), cv = el.querySelector('canvas'); let urShown = 0;
            return (S) => {
                urShown = ease(urShown, S.ur, S.dt, 140, S.jumped); ur.textContent = urShown.toFixed(2);
                const [x, W, H] = fitCanvas(cv); const N = 45, bins = new Array(N).fill(0); const hs = hitsSoFar(S);
                for (const o of hs) { const b = Math.floor(((o.off + span) / (2 * span)) * N); if (b >= 0 && b < N) bins[b]++; }
                const mx = Math.max(1, ...bins), bh = H * .72, top = H * .2;
                for (let i = 0; i < N; i++) { const h = (bins[i] / mx) * bh; const c = (i + .5) / N - .5; x.fillStyle = Math.abs(c) * 2 * span <= w[300] ? 'rgba(220,235,255,.9)' : Math.abs(c) * 2 * span <= w[100] ? 'rgba(134,239,172,.8)' : 'rgba(252,211,77,.8)'; x.fillRect((i / N) * W + .5, top + bh - h, W / N - 1, h); }
                x.fillStyle = 'rgba(255,255,255,.5)'; x.font = `${H * .12}px Segoe UI`; x.textAlign = 'center';
                for (const m of [-60, -30, 0, 30, 60]) if (Math.abs(m) < span) x.fillText(m > 0 ? `+${m}` : String(m), W / 2 + (m / span) * (W / 2), H - 1);
                for (const o of S.recent.slice(0, 12)) { x.fillStyle = tickCol(o.off); x.fillRect(W / 2 + (o.off / span) * (W / 2) - 1, 0, 2, top * .8); }
                x.fillStyle = '#fff'; const ax = W / 2 + (S.avgOff / span) * (W / 2); x.beginPath(); x.moveTo(ax - 4, 0); x.lineTo(ax + 4, 0); x.lineTo(ax, 6); x.fill();
            };
        },
        visual: (el) => {
            const cols = ['#a855f7', '#ef4444', '#f59e0b', '#facc15', '#a3e635', '#22c55e', '#a3e635', '#facc15', '#f59e0b', '#ef4444', '#a855f7'];
            el.innerHTML = `<div class="tvis"><div class="tks2"></div><div class="rb">${cols.map((c) => `<span style="background:${c}"></span>`).join('')}<i class="mk" style="left:50%"></i><span class="chev">⌃</span></div><div class="cnt tn">${cols.map((c) => `<span style="color:${c}">0</span>`).join('')}</div></div>`;
            const tks = el.querySelector('.tks2'), cnt = [...el.querySelectorAll('.cnt span')], chev = el.querySelector('.chev'); let lastN = -1;
            return (S) => {
                tks.innerHTML = S.recent.slice(0, 30).map((o) => { const b = Math.max(0, Math.min(10, Math.floor(((o.off + span) / (2 * span)) * 11))); return `<i style="left:${50 + Math.max(-1, Math.min(1, o.off / span)) * 50}%;background:${cols[b]};opacity:${(1 - (S.t - o.t) / 3000).toFixed(2)}"></i>`; }).join('');
                if (S.nOff !== lastN) { lastN = S.nOff; const n = new Array(11).fill(0); for (const o of hitsSoFar(S)) n[Math.max(0, Math.min(10, Math.floor(((o.off + span) / (2 * span)) * 11)))]++; cnt.forEach((c, i) => { c.textContent = n[i]; }); }
                chev.style.left = `${50 + Math.max(-1, Math.min(1, S.avgOff / span)) * 50}%`;
            };
        },
        stack: (el) => {
            el.innerHTML = `<div class="tstack"><div class="bars"></div><i class="mid2"></i><i class="tri"></i></div>`; const bars = el.querySelector('.bars'), tri = el.querySelector('.tri');
            const col = (o) => { const a = Math.abs(o.off); return a <= w[300] / 2 ? '#ffffff' : a <= w[300] ? '#fde047' : a <= w[100] ? '#4ade80' : o.off < 0 ? '#6366f1' : '#38bdf8'; };
            return (S) => { bars.innerHTML = S.recent.slice(0, 40).map((o) => `<i style="left:${50 + Math.max(-1, Math.min(1, o.off / span)) * 50}%;background:${col(o)};opacity:${(1 - (S.t - o.t) / 3000).toFixed(2)}"></i>`).join(''); tri.style.left = `${50 + Math.max(-1, Math.min(1, S.avgOff / span)) * 50}%`; };
        },
        glow: (el) => {
            el.innerHTML = `<div class="tglow"><div class="ur3 tn">UR: 0.00</div><div class="ch"><span>⌄</span></div><div class="bz"><i class="z" style="left:0;width:100%;background:#eab308"></i><i class="z" style="left:${50 - (w[100] / span) * 50}%;width:${(w[100] / span) * 100}%;background:#4ade80"></i><i class="z" style="left:${50 - (w[300] / span) * 50}%;width:${(w[300] / span) * 100}%;background:#38bdf8"></i><span class="tks"></span><i class="tk" style="left:50%;background:#fff"></i></div></div>`;
            const ur = el.querySelector('.ur3'), ch = el.querySelector('.ch span'), tks = el.querySelector('.tks'); let urShown = 0;
            return (S) => { urShown = ease(urShown, S.ur, S.dt, 140, S.jumped); ur.textContent = `UR: ${urShown.toFixed(2)}`; ch.style.left = `${50 + Math.max(-1, Math.min(1, S.avgOff / span)) * 50}%`;
                tks.innerHTML = S.recent.slice(0, 30).map((o) => { const c = tickCol(o.off); return `<i class="tk" style="left:${50 + Math.max(-1, Math.min(1, o.off / span)) * 50}%;background:${c};box-shadow:0 0 .6cqw ${c};opacity:${(1 - (S.t - o.t) / 3000).toFixed(2)}"></i>`; }).join(''); };
        },
    };
    TB.el = {
        ms: (el, st, it) => {
            el.innerHTML = `<div class="tms"><div class="w1">&nbsp;</div><div class="w2 tn">&nbsp;</div></div>`; const w1 = el.querySelector('.w1'), w2 = el.querySelector('.w2'); let lastT = -1;
            if (it && it.thumb) { w1.textContent = 'LATE'; w1.style.color = '#ef4444'; w2.textContent = '+33.34ms'; w2.style.color = '#ef4444'; return () => {}; }
            return (S) => { const o = S.recent[0]; if (!o || o.t === lastT || S.t - o.t > 150) return; lastT = o.t;
                const out = Math.abs(o.off) > w[300], col = o.off < 0 ? '#60a5fa' : '#ef4444';
                w1.textContent = out ? (o.off < 0 ? 'EARLY' : 'LATE') : ' '; w1.style.color = col; w2.textContent = `${o.off > 0 ? '+' : ''}${o.off.toFixed(2)}ms`; w2.style.color = out ? col : '#fff';
                w1.getAnimations().forEach((a) => a.cancel()); w1.animate([{ opacity: 1, transform: 'scale(1.15)' }, { opacity: 1, transform: 'scale(1)', offset: .2 }, { opacity: 0 }], { duration: 700, fill: 'forwards' });
                w2.getAnimations().forEach((a) => a.cancel()); w2.animate([{ opacity: 1 }, { opacity: 1, offset: .6 }, { opacity: .35 }], { duration: 900, fill: 'forwards' }); };
        },
    };
    /* Ez2Lazer-like accuracy slots (owner 2026-12-20): now, the most still possible (every object left at its best)
       and the least (every object left missed), from the counted judgements so far */
    const accN = Math.max(1, counted.length);
    TB.acc.slots = (el) => {
        el.classList.add('card'); el.style.cssText += ';padding:.5cqw .9cqw';
        el.innerHTML = `<div class="aslots">${[['now', L('目前')], ['max', L('最高可能')], ['min', L('最低可能')]].map(([k, l]) => `<div class="as-${k}"><span class="lbl">${l}</span><b class="tn"></b></div>`).join('')}</div>`;
        const now = el.querySelector('.as-now b'), mx = el.querySelector('.as-max b'), mn = el.querySelector('.as-min b');
        let shown = [100, 100, 0];
        return (S) => {
            const k = bsearch(counted, S.t, 'jt'); const a = S.acc / 100;
            const want = [S.acc, ((a * k + (accN - k)) / accN) * 100, ((a * k) / accN) * 100];
            shown = shown.map((v, i) => ease(v, want[i], S.dt, 110, S.jumped));
            now.textContent = `${shown[0].toFixed(2)}%`; mx.textContent = `${shown[1].toFixed(2)}%`; mn.textContent = `${shown[2].toFixed(2)}%`;
        };
    };
    TB.keys = {
        bpm: (el) => {
            el.innerHTML = `<div class="tkb">${keyNames.map((k, i) => `<div class="row3" style="--kc:${keyCol[i]}"><div class="trail2" data-k="${k}"></div><div class="n2 tn">0</div><div class="lab">${k.replace(/^K/, '').replace(/^M/, 'M')}</div><div class="bp tn"><span>0</span><small>bpm</small></div></div>`).join('')}</div>`;
            const rows = keyNames.map((k, i) => { const r = el.querySelectorAll('.row3')[i]; return { k, trail: r.querySelector('.trail2'), n: r.querySelector('.n2'), lab: r.querySelector('.lab'), bp: r.querySelector('.bp span') }; });
            const WIN = 1400;
            return (S) => { for (const r of rows) { r.n.textContent = S.keyCount[r.k]; r.lab.classList.toggle('down', !!S.down[r.k]); r.bp.textContent = keyBpm(r.k, S.t);
                r.trail.innerHTML = held[r.k].filter((h) => h.e > S.t - WIN && h.s <= S.t).map((h) => { const a = ((S.t - Math.min(h.e, S.t)) / WIN) * 100, b = ((S.t - h.s) / WIN) * 100; return `<i style="right:${a}%;width:${Math.max(4, b - a)}%"></i>`; }).join(''); } };
        },
        lane: (el) => {
            el.innerHTML = `<div class="klane">${keyNames.map((k, i) => `<div class="kl" style="--kc:${keyCol[i]}"><b class="tn">0</b><small>${k.replace(/^K/, '')}</small></div>`).join('')}</div>`;
            const boxes = keyNames.map((k, i) => { const d = el.querySelectorAll('.kl')[i]; return { k, d, n: d.querySelector('b') }; });
            return (S) => { for (const b of boxes) { b.n.textContent = S.keyCount[b.k]; b.d.classList.toggle('down', !!S.down[b.k]); } };
        },
        count: (el) => {
            el.innerHTML = `<div class="tkc">${keyNames.map((k) => `<div class="row3"><div class="sqs">${'<i></i>'.repeat(4)}</div><span class="n3 tn">0</span><i class="bar3"></i><span>${k}</span></div>`).join('')}</div>`;
            const rows = keyNames.map((k, i) => { const r = el.querySelectorAll('.row3')[i]; return { k, sq: [...r.querySelectorAll('.sqs i')], n: r.querySelector('.n3') }; });
            return (S) => { for (const r of rows) { r.n.textContent = S.keyCount[r.k]; const recent = (P.keyPress[r.k] || []).filter((p) => p <= S.t && p > S.t - 800).length; r.sq.forEach((q, i) => q.classList.toggle('on', i >= 4 - Math.min(4, recent))); } };
        },
    };
    TB.player = {
        banner: (el) => {
            el.innerHTML = `<div class="tuc" style="background:linear-gradient(90deg,rgba(20,24,60,.55),rgba(20,24,60,.15)),${BG} center/cover"><div class="top"><div class="av" style="background-image:${ava && ava.src ? `url('${ava.src}')` : 'linear-gradient(135deg,var(--acc),#a78bfa)'}"></div><div><div class="nm2">${hx(player)}</div><div class="tags">${flag && flag.src ? `<img src="${flag.src}" style="height:1cqw;border-radius:.15cqw">` : ''}${(modsText.match(/[A-Z][A-Z0-9]/g) || []).map((m) => `<span>${m}</span>`).join('')}</div></div><div class="hex tn">#?</div></div>
                <div class="bot"><span class="gr tn">${whoNums.rank || '–'}</span><div>pp<b class="tn">${whoNums.pp || '–'}</b></div><div>country<b class="tn">${whoNums.country || '–'}</b></div></div></div>`;
            const hex = el.querySelector('.hex'); return (S) => { hex.textContent = `#${S.pos + 1}`; };
        },
        stats: (el) => {
            el.innerHTML = `<div class="tus"><div class="av" style="background-image:${ava && ava.src ? `url('${ava.src}')` : 'linear-gradient(135deg,var(--acc),#a78bfa)'}"></div><div><div class="nm2">${hx(player)}</div><div class="ln">Performance: ${whoNums.pp || '–'}pp</div><div class="ln">Global: ${whoNums.rank || '–'}</div><div class="ln">Country: ${whoNums.country || '–'}</div></div><div class="big tn">#?</div></div>`;
            const big = el.querySelector('.big'); return (S) => { big.textContent = `#${S.pos + 1}`; };
        },
    };
    B.time = (el, st, it) => {
        if (st === 'all') {
            el.classList.add('card'); el.style.cssText += ';padding:.5cqw .8cqw;width:20cqw';
            el.innerHTML = `<div class="tal"><div><span class="lbl">${L('剩餘時間')}</span><b class="tn tl"></b></div><div class="bk"><span class="lbl">${L('休息')}</span><b class="tn bn"></b></div><span class="tn lbl tot">${L('共 {0}', fmt(t1 - t0))}</span></div><canvas style="display:block;width:100%;height:3.2cqw;margin-top:.3cqw"></canvas>`;
            const tl = el.querySelector('.tl'), bk = el.querySelector('.bk'), bn = el.querySelector('.bn'), cv = el.querySelector('canvas');
            return (S) => {
                const b = BRKS.find((x) => S.t > x.start && S.t < x.end - 200);
                let left = b ? b.end - S.t : null;
                if (it && it.demo) { const ph = nowMs() % 8000; left = ph > 4500 ? 8000 - ph : null; }
                bk.classList.toggle('on', left != null); if (left != null) bn.textContent = Math.ceil(left / 1000 / rate);
                tl.textContent = fmt(Math.max(0, t1 - Math.max(t0, S.t)));
                const [x, W, H] = fitCanvas(cv); drawCurve(x, W, H, S.prog, ccOf(el), { breaks: true, hl: b });
            };
        }
        if (st === 'ring') { el.innerHTML = `<div class="ttr">${ringSvg('')}<span class="tn"></span></div>`; const arc = el.querySelector('.arc'), sp = el.querySelector('span');
            return (S) => { arc.setAttribute('stroke-dashoffset', (106.8 * (1 - S.prog)).toFixed(2)); sp.textContent = fmt(Math.max(0, t1 - Math.max(t0, S.t))); }; }
        el.innerHTML = '<div class="ttime tn"></div>'; const d = el.firstChild;
        return (S) => { const ms = Math.max(0, (t1 - Math.max(t0, S.t)) / rate); d.textContent = `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}.${String(Math.floor(ms / 10) % 100).padStart(2, '0')}`; };
    };
    // ---------- 15 new parts ----------
    const thumbOf = (it) => !!(it && it.thumb);
    const escH = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const bsearch = (arr, t, key) => { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if ((key ? arr[m][key] : arr[m]) <= t) lo = m + 1; else hi = m; } return lo; };
    const accCol = () => getComputedStyle(root).getPropertyValue('--acc').trim() || '#f472b6';

    // music: decoded once (mono, 22 kHz) so the spectrum is the same live, in thumbnails and in rendered videos
    const music = { pcm: null, sr: 22050, loading: false };
    const loadMusic = () => {
        if (music.pcm || music.loading) return; music.loading = true;
        const url = ctx.audioUrl; if (!url) return;
        fetch(url).then((r) => r.arrayBuffer()).then((b) => new OfflineAudioContext(1, 1, music.sr).decodeAudioData(b)).then((buf) => {
            const n = buf.length, out = new Float32Array(n), chs = buf.numberOfChannels;
            for (let c = 0; c < chs; c++) { const d = buf.getChannelData(c); for (let i = 0; i < n; i++) out[i] += d[i] / chs; }
            music.pcm = out; music.sr = buf.sampleRate;
        }).catch((err) => console.warn('hud-demo music', err));
    };
    const FFT_N = 1024, hann = new Float32Array(FFT_N).map((_, i) => .5 - .5 * Math.cos((2 * Math.PI * i) / (FFT_N - 1)));
    const fre = new Float32Array(FFT_N), fim = new Float32Array(FFT_N);
    const rev = new Uint16Array(FFT_N); { const bits = Math.log2(FFT_N); for (let i = 0; i < FFT_N; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); rev[i] = r; } }
    let specCache = { t: NaN, mag: null };
    // magnitudes (0..1) of FFT_N/2 bins at map time t
    const spectrumAt = (t) => {
        if (!music.pcm) { loadMusic(); return null; }
        if (Math.abs(t - specCache.t) < 4) return specCache.mag;
        const c = Math.floor((t / 1000) * music.sr) - FFT_N / 2;
        for (let i = 0; i < FFT_N; i++) { const s = music.pcm[c + rev[i]] || 0; fre[i] = s * hann[rev[i]]; fim[i] = 0; }
        for (let size = 2; size <= FFT_N; size <<= 1) { const h = size >> 1, step = (-2 * Math.PI) / size;
            for (let i = 0; i < FFT_N; i += size) for (let j = 0; j < h; j++) { const wr = Math.cos(step * j), wi = Math.sin(step * j), a = i + j, b = a + h;
                const tr = fre[b] * wr - fim[b] * wi, ti = fre[b] * wi + fim[b] * wr; fre[b] = fre[a] - tr; fim[b] = fim[a] - ti; fre[a] += tr; fim[a] += ti; } }
        const mag = new Float32Array(FFT_N / 2);
        for (let i = 0; i < FFT_N / 2; i++) { const m = Math.hypot(fre[i], fim[i]) / (FFT_N / 4); mag[i] = Math.pow(Math.max(0, Math.min(1, (20 * Math.log10(m + 1e-6) + 46) / 46)), 1.3); }
        specCache = { t, mag }; return mag;
    };
    const waveAt = (t, n) => { if (!music.pcm) { loadMusic(); return null; } const c = Math.floor((t / 1000) * music.sr), out = new Float32Array(n); for (let i = 0; i < n; i++) out[i] = music.pcm[c - n + i * 2] || 0; return out; };
    // log-spaced bands from ~40 Hz to ~9 kHz
    const bandsOf = (mag, n) => { const out = new Float32Array(n), nyq = music.sr / 2, bins = mag.length;
        for (let k = 0; k < n; k++) { const f0 = 40 * Math.pow(9000 / 40, k / n), f1 = 40 * Math.pow(9000 / 40, (k + 1) / n); const b0 = Math.max(1, Math.floor((f0 / nyq) * bins)), b1 = Math.max(b0 + 1, Math.ceil((f1 / nyq) * bins));
            let m = 0; for (let b = b0; b < b1 && b < bins; b++) m = Math.max(m, mag[b]); out[k] = m; } return out; };

    B.spec = (el, st) => {
        loadMusic();
        const round = st === 'ring' || st === 'cover';
        const dims = { ring: [13, 13], cover: [13, 13], mirror: [26, 7], led: [22, 6.5], curve: [26, 6] }[st] || [26, 6.5];
        el.innerHTML = `<canvas style="display:block;width:${dims[0]}cqw;height:${dims[1]}cqw"></canvas>`; const cv = el.firstChild;
        const N = round ? 72 : st === 'led' ? 20 : st === 'curve' ? 64 : 48; const sm = new Float32Array(N), peak = new Float32Array(N);
        let cover = null;
        if (st === 'cover') { const m = String(coverVar && coverVar !== 'none' ? coverVar : BG).match(/url\(["']?(.*?)["']?\)/); if (m) { cover = new Image(); cover.src = m[1]; } }
        return (S) => { const [x, W, H] = fitCanvas(cv); const col = accCol();
            const mag = spectrumAt(S.t); const b = mag ? bandsOf(mag, N) : new Float32Array(N);
            const k = S.jumped ? 1 : 1 - Math.exp(-S.dt / 60); for (let i = 0; i < N; i++) { sm[i] = b[i] > sm[i] ? b[i] : sm[i] + (b[i] - sm[i]) * k * .6; peak[i] = Math.max(sm[i], peak[i] - S.dt * .0006); }
            x.fillStyle = col; x.strokeStyle = col; x.shadowColor = col; x.shadowBlur = S.kiai ? H * .08 : 0;
            if (round) { const cx = W / 2, cy = H / 2, r0 = Math.min(W, H) * (st === 'cover' ? .33 : .3), r1 = Math.min(W, H) * .17; x.lineCap = 'round'; x.lineWidth = Math.max(1.5, (2 * Math.PI * r0) / N * .5);
                for (let i = 0; i < N; i++) { const a = (i / N) * Math.PI * 2 - Math.PI / 2, l = r1 * sm[i < N / 2 ? i : N - 1 - i] + 1; x.beginPath(); x.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); x.lineTo(cx + Math.cos(a) * (r0 + l), cy + Math.sin(a) * (r0 + l)); x.stroke(); }
                x.shadowBlur = 0;
                if (cover && cover.complete && cover.naturalWidth) { const r = r0 * .9, iw = cover.naturalWidth, ih = cover.naturalHeight, sc = Math.max((2 * r) / iw, (2 * r) / ih); x.save(); x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.clip(); x.drawImage(cover, cx - (iw * sc) / 2, cy - (ih * sc) / 2, iw * sc, ih * sc); x.restore(); x.lineWidth = 1.5; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.stroke(); }
                else { x.beginPath(); x.arc(cx, cy, r0 * (.92 + S.pulse * S.pw * .05), 0, Math.PI * 2); x.lineWidth = 1.5; x.globalAlpha = .5; x.stroke(); x.globalAlpha = 1; }
                return; }
            const bw = W / N;
            if (st === 'mirror') { for (let i = 0; i < N; i++) { const h = Math.max(H * .02, sm[i] * H * .5); x.globalAlpha = .55 + sm[i] * .45; x.fillRect(i * bw + bw * .15, H / 2 - h, bw * .7, h * 2); } }
            else if (st === 'led') { const R = 12, gh = H / R; for (let i = 0; i < N; i++) { const lit = Math.round(sm[i] * R), pk = Math.min(R - 1, Math.round(peak[i] * R)); for (let r = 0; r < R; r++) { const on = r < lit; x.globalAlpha = on ? 1 : .1; x.fillStyle = r >= R - 2 ? '#f87171' : r >= R - 4 ? '#fcd34d' : col; x.fillRect(i * bw + bw * .12, H - (r + 1) * gh + gh * .18, bw * .76, gh * .64); }
                    x.globalAlpha = 1; x.fillStyle = '#fff'; if (pk > 0) x.fillRect(i * bw + bw * .12, H - (pk + 1) * gh + gh * .18, bw * .76, gh * .4); } }
            else if (st === 'curve') { const pts = Array.from(sm, (v, i) => [((i + .5) / N) * W, H - 2 - v * (H - 4)]); const path = new Path2D(); path.moveTo(0, H); path.lineTo(pts[0][0], pts[0][1]);
                for (let i = 1; i < N; i++) { const [px, py] = pts[i - 1], [qx, qy] = pts[i]; path.quadraticCurveTo(px, py, (px + qx) / 2, (py + qy) / 2); } path.lineTo(W, pts[N - 1][1]); path.lineTo(W, H); path.closePath();
                const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, col); g.addColorStop(1, 'transparent'); x.globalAlpha = .55; x.fillStyle = g; x.fill(path); x.globalAlpha = 1; x.lineWidth = 2; x.stroke(path); }
            else { for (let i = 0; i < N; i++) { const h = Math.max(H * .03, sm[i] * H); x.globalAlpha = .55 + sm[i] * .45; x.fillRect(i * bw + bw * .15, H - h, bw * .7, h); } }
            x.globalAlpha = 1; x.shadowBlur = 0; };
    };
    B.vinyl = (el, st) => {
        const cover = coverVar && coverVar !== 'none' ? coverVar : BG;
        const title = meta.TitleUnicode || meta.Title || '', artist = meta.ArtistUnicode || meta.Artist || '';
        el.innerHTML = `<div class="vny${st === 'only' ? ' only' : ''}"><div class="disc"><i style="background:${cover} center/cover"></i></div>${st === 'only' ? '' : `<div class="vt"><b>${escH(title)}</b><span>${escH(artist)}</span><small class="tn"></small></div>`}</div>`;
        const disc = el.querySelector('.disc'), tm = el.querySelector('small');
        // one steady speed (about 20 turns a minute), whatever the song's tempo
        return (S) => { disc.style.transform = `rotate(${((nowMs() * .12) % 360).toFixed(1)}deg)`;
            if (tm) tm.textContent = `${fmt(Math.max(0, S.t - t0))} / ${fmt(t1 - t0)}`; };
    };

    B.brk = (el, st, it) => {
        const brks = (map.breaks || []).filter((b) => b.end - b.start > 1500);
        const ring = st !== 'bar';
        el.innerHTML = ring ? `<div class="brk">${ringSvg('')}<div><b class="tn"></b><small>${L('休息')}</small></div></div>` : `<div class="brkb card"><div class="bh"><span class="lbl">${L('休息')}</span><b class="tn"></b><span class="lbl">${L('秒後繼續')}</span></div><canvas style="display:block;width:20cqw;height:3cqw;margin-top:.25cqw"></canvas></div>`;
        const box = el.firstChild, n = el.querySelector('b'), arc = el.querySelector('.arc'), cv = el.querySelector('canvas');
        let curT = t0, curB = null;
        const show = (left, frac) => { n.textContent = Math.ceil(left / 1000 / rate); if (arc) arc.setAttribute('stroke-dashoffset', (106.8 * frac).toFixed(2));
            if (cv) { const [x, W, H] = fitCanvas(cv); drawCurve(x, W, H, (curT - t0) / (t1 - t0), ccOf(el), { breaks: true, hl: curB }); } };
        if (it && it.demo) return (S) => { const left = 6000 - (nowMs() % 6000); curB = BRKS[0] || null; curT = curB ? curB.end - left : S.t; box.style.opacity = 1; show(left, left / 6000); };
        if (thumbOf(it)) { box.style.opacity = 1; show(3000, .4); return () => {}; }
        return (S) => { const b = brks.find((x) => S.t > x.start && S.t < x.end); box.style.opacity = b && S.t < b.end - 200 ? 1 : 0; curT = S.t; curB = b; if (b) show(b.end - S.t, (b.end - S.t) / (b.end - b.start)); };
    };

    // the result each judged object ends as, coloured: misses red, 100s (and worse) yellow
    const marks = counted.map((e) => ({ t: e.jt, r: e.result })).filter((m) => m.r !== '300');
    B.prog = (el, st) => {
        const card = st === 'card', withCurve = st !== 'bar';
        el.innerHTML = card ? `<div class="card" style="padding:.45cqw .7cqw"><div style="display:flex;justify-content:space-between" class="tn lbl"><span class="a"></span><span class="b"></span></div><canvas style="display:block;width:26cqw;height:4.2cqw;margin-top:.25cqw"></canvas></div>`
            : `<canvas style="display:block;width:${withCurve ? 34 : 40}cqw;height:${withCurve ? 4.4 : 1.4}cqw"></canvas>`;
        const cv = el.querySelector('canvas'), a = el.querySelector('.a'), b = el.querySelector('.b');
        const markCol = (r) => (r === 'MISS' ? '#f87171' : r === '50' ? '#fb923c' : '#fcd34d');
        return (S) => { const [x, W, H] = fitCanvas(cv); const X = (t) => ((t - t0) / (t1 - t0)) * W;
            if (withCurve && !card) { drawCurve(x, W, H, S.prog, ccOf(el), { breaks: true });
                for (const m of marks) { if (m.t > S.t) break; const miss = m.r === 'MISS'; x.fillStyle = markCol(m.r); x.globalAlpha = miss ? 1 : .85; x.fillRect(X(m.t) - (miss ? 1 : .7), miss ? 0 : H * .45, miss ? 2 : 1.4, miss ? H : H * .55); }
                x.globalAlpha = 1; return; }
            const barH = withCurve ? H * .3 : H, top = H - barH;
            if (withCurve) drawCurve(x, W, top - 2, S.prog, ccOf(el), { head: false, breaks: true });
            const y = top + barH * .5, bh = barH * .28;
            x.fillStyle = 'rgba(255,255,255,.16)'; x.fillRect(0, y - bh / 2, W, bh); x.fillStyle = withCurve ? ccOf(el) : accCol(); x.fillRect(0, y - bh / 2, S.prog * W, bh);
            for (const m of marks) { if (m.t > S.t) break; const miss = m.r === 'MISS'; x.fillStyle = markCol(m.r); const mh = miss ? barH : barH * .7; x.fillRect(X(m.t) - (miss ? 1.2 : .8), y - mh / 2, miss ? 2.4 : 1.6, mh); }
            x.fillStyle = '#fff'; x.beginPath(); x.arc(S.prog * W, y, bh * .9, 0, Math.PI * 2); x.fill();
            if (a) { a.textContent = fmt(Math.max(0, S.t - t0)); b.textContent = `${S.counts.MISS}✕  ${S.counts[100] + S.counts[50]}△`; } };
    };

    B.cgraph = (el) => {
        el.classList.add('card'); el.style.cssText += ';padding:.45cqw .6cqw';
        el.innerHTML = `<div style="display:flex;justify-content:space-between;gap:1cqw"><span class="lbl">Combo</span><span class="tn lbl v"></span></div><canvas style="width:16cqw;height:4.5cqw;display:block;margin-top:.2cqw"></canvas>`;
        const cv = el.querySelector('canvas'), v = el.querySelector('.v'); const top = Math.max(1, ...ev.map((e) => e.comboAfter || 0));
        return (S) => { const [x, W, H] = fitCanvas(cv); const X = (t) => ((t - t0) / (t1 - t0)) * W, Y = (c) => H - (c / top) * (H - 2);
            const n = evAt(S.t); const col = accCol(); const line = new Path2D(); let lx = 0, started = false;
            x.strokeStyle = 'rgba(255,255,255,.08)'; x.lineWidth = 1; for (let q = 1; q < 4; q++) { x.beginPath(); x.moveTo(0, (H * q) / 4); x.lineTo(W, (H * q) / 4); x.stroke(); }
            for (let k = 0; k <= n; k++) { const e = ev[k]; if (e.comboAfter == null) continue; const px = X(e.jt), py = Y(e.comboAfter); started ? line.lineTo(px, py) : line.moveTo(px, py); started = true; lx = px; }
            if (started) { const area = new Path2D(line); area.lineTo(lx, H); area.lineTo(X(ev[0].jt), H); area.closePath(); x.globalAlpha = .3; x.fillStyle = col; x.fill(area); x.globalAlpha = 1; x.strokeStyle = col; x.lineWidth = 1.6; x.stroke(line); }
            for (let k = 0; k <= n; k++) if (ev[k].count && ev[k].result === 'MISS') { x.fillStyle = '#f87171'; x.fillRect(X(ev[k].jt) - .75, 0, 1.5, H); }
            v.textContent = `${S.combo}x / ${S.best}x`; };
    };

    // where the cursor was on each hit circle (std): the circle's radius is the edge
    const hitPos = MODE === 0 && prep.posAt ? objs.filter((o) => o.headResult && o.headResult !== 'MISS' && o.headAt != null).map((o) => { const p = prep.posAt(o.headAt); return { t: o.headAt, dx: (p.x - (o.sx ?? o.x)) / (prep.radius || 40), dy: (p.y - (o.sy ?? o.y)) / (prep.radius || 40), r: o.headResult }; }).sort((a, b) => a.t - b.t) : [];
    B.scatter = (el) => {
        el.classList.add('card'); el.style.cssText += ';padding:.45cqw .6cqw';
        el.innerHTML = `<div class="lbl">${L('打擊位置')}</div><canvas style="width:9cqw;height:9cqw;display:block;margin-top:.2cqw"></canvas><div class="tn lbl v" style="text-align:center"></div>`;
        const cv = el.querySelector('canvas'), v = el.querySelector('.v');
        return (S) => { const [x, W, H] = fitCanvas(cv); const cx = W / 2, cy = H / 2, R = Math.min(W, H) * .42;
            x.strokeStyle = 'rgba(255,255,255,.35)'; x.lineWidth = 1.2; x.beginPath(); x.arc(cx, cy, R, 0, Math.PI * 2); x.stroke();
            x.strokeStyle = 'rgba(255,255,255,.12)'; x.beginPath(); x.moveTo(cx - R, cy); x.lineTo(cx + R, cy); x.moveTo(cx, cy - R); x.lineTo(cx, cy + R); x.stroke();
            const n = bsearch(hitPos, S.t, 't'); let sx = 0, sy = 0, c = 0;
            for (let k = Math.max(0, n - 300); k < n; k++) { const p = hitPos[k], age = (n - k) / 300; x.globalAlpha = Math.max(.12, 1 - age); x.fillStyle = JC[p.r] || '#fff'; x.beginPath(); x.arc(cx + p.dx * R, cy + p.dy * R, Math.max(1.2, W * .012), 0, Math.PI * 2); x.fill(); sx += p.dx; sy += p.dy; c++; }
            x.globalAlpha = 1; if (c) { x.strokeStyle = accCol(); x.lineWidth = 1.5; const mx = cx + (sx / c) * R, my = cy + (sy / c) * R; x.beginPath(); x.moveTo(mx - 4, my); x.lineTo(mx + 4, my); x.moveTo(mx, my - 4); x.lineTo(mx, my + 4); x.stroke(); }
            const last = hitPos.slice(Math.max(0, n - 100), n); v.textContent = last.length ? L('中心距離 {0}%', Math.round((last.reduce((a, p) => a + Math.hypot(p.dx, p.dy), 0) / last.length) * 100)) : '—'; };
    };

    // a small copy of the play area: objects about to be hit, and the cursor (std) / catcher (catch)
    B.minifield = (el) => {
        el.classList.add('card'); el.style.cssText += ';padding:.4cqw';
        el.innerHTML = `<canvas style="width:13cqw;height:9.75cqw;display:block"></canvas>`; const cv = el.firstChild;
        const pre = prep.preempt || 800;
        return (S) => { const [x, W, H] = fitCanvas(cv); const col = accCol();
            if (MODE === 2) { const sx = W / 512; const lo = bsearch(objs, S.t - 100, 'time');
                for (let k = lo; k < objs.length; k++) { const o = objs[k]; if (o.time > S.t + pre) break; const y = H - 6 - ((o.time - S.t) / pre) * (H - 10); x.fillStyle = o.kind === 'fruit' ? '#fda4af' : '#fde68a'; x.beginPath(); x.arc(o.x * sx, y, o.kind === 'tiny' ? 1.2 : o.kind === 'fruit' ? 3 : 2, 0, Math.PI * 2); x.fill(); }
                const c = prep.catcherAt(S.t); const cxp = (typeof c === 'number' ? c : c.x) * sx, cw = (prep.catchWidth || 100) * sx; x.fillStyle = col; x.fillRect(cxp - cw / 2, H - 5, cw, 3); return; }
            const sx = W / 512, sy = H / 384, r = Math.max(2, (prep.radius || 40) * sx);
            const lo = bsearch(objs, S.t - 400, 'time');
            for (let k = Math.min(objs.length - 1, lo + 40); k >= Math.max(0, lo - 10); k--) { const o = objs[k]; if (o.time > S.t + pre || (o.end ?? o.time) < S.t - 150) continue;
                const a = o.time > S.t ? 1 - (o.time - S.t) / pre : 1; x.globalAlpha = Math.max(.15, a);
                const pts = o.path && (Array.isArray(o.path) ? o.path : o.path.path);
                if (o.kind === 'slider' && pts && pts.length) { const ox = (o.sx ?? o.x) - o.x, oy = (o.sy ?? o.y) - o.y; x.strokeStyle = 'rgba(255,255,255,.3)'; x.lineWidth = r * 1.6; x.lineCap = 'round'; x.lineJoin = 'round'; x.beginPath(); pts.forEach((p, i) => (i ? x.lineTo((p.x + ox) * sx, (p.y + oy) * sy) : x.moveTo((p.x + ox) * sx, (p.y + oy) * sy))); x.stroke(); }
                x.strokeStyle = o.kind === 'spinner' ? 'rgba(255,255,255,.5)' : '#fff'; x.lineWidth = 1.2; x.beginPath(); x.arc((o.sx ?? o.x) * sx, (o.sy ?? o.y) * sy, o.kind === 'spinner' ? H * .4 : r, 0, Math.PI * 2); x.stroke(); }
            x.globalAlpha = 1; const tr = []; for (let k = 8; k >= 0; k--) tr.push(prep.posAt(S.t - k * 16));
            x.strokeStyle = col; x.lineWidth = 1.5; x.beginPath(); tr.forEach((p, i) => (i ? x.lineTo(p.x * sx, p.y * sy) : x.moveTo(p.x * sx, p.y * sy))); x.stroke();
            const p = tr[tr.length - 1]; x.fillStyle = col; x.beginPath(); x.arc(p.x * sx, p.y * sy, 2.6, 0, Math.PI * 2); x.fill(); };
    };

    // how hard the moment is: objects per second (and std's jump size) against the map's own peak
    const loadAt = (() => { const ts = objs.map((o) => o.time); const nps = (t) => (bsearch(ts, t + 1000) - bsearch(ts, t - 1000)) / 2 * rate;
        const samples = []; for (let t = t0; t <= t1; t += 500) samples.push(nps(t)); const peak = Math.max(1, samples.slice().sort((a, b) => a - b)[Math.floor(samples.length * .97)] || 1);
        return (t) => ({ nps: nps(t), v: Math.min(1.15, nps(t) / peak) }); })();
    const LOADS = [[.25, L('輕鬆'), '#86efac'], [.5, L('普通'), '#93c5fd'], [.75, L('密集'), '#fcd34d'], [.95, L('困難'), '#fb923c'], [9, L('爆發'), '#f87171']];
    B.sect = (el, st) => {
        const gauge = st !== 'bar';
        el.classList.add('card'); el.style.cssText += `;padding:.45cqw .8cqw;text-align:center${gauge ? '' : ';width:14cqw;text-align:left'}`; // the bar keeps its width in every language
        el.innerHTML = gauge ? `<div class="lbl">${L('段落難度')}</div><svg viewBox="0 0 100 58" style="width:10cqw;display:block;margin:.2cqw auto 0"><defs><linearGradient id="sg" x1="0" x2="1"><stop offset="0" stop-color="#86efac"/><stop offset=".55" stop-color="#fcd34d"/><stop offset="1" stop-color="#f87171"/></linearGradient></defs><path d="M10 52 A40 40 0 0 1 90 52" fill="none" stroke="url(#sg)" stroke-width="7" stroke-linecap="round" opacity=".85"/><line class="nd" x1="50" y1="52" x2="50" y2="18" stroke="#fff" stroke-width="3" stroke-linecap="round"/><circle cx="50" cy="52" r="4" fill="#fff"/></svg><b class="nm" style="font-size:1.05cqw"></b> <span class="tn lbl np"></span>`
            : `<div style="display:flex;justify-content:space-between;gap:1cqw"><span class="lbl">${L('段落難度')}</span><b class="nm" style="font-size:.85cqw"></b></div><div class="sbar"><i></i></div><div class="tn lbl np" style="text-align:right"></div>`;
        const nd = el.querySelector('.nd'), nm = el.querySelector('.nm'), np = el.querySelector('.np'), bar = el.querySelector('.sbar i'); let sv = 0;
        return (S) => { const l = loadAt(S.t); sv = ease(sv, l.v, S.dt, 250, S.jumped); const lv = LOADS.find((q) => sv < q[0]);
            if (nd) nd.setAttribute('transform', `rotate(${(Math.min(1, sv) * 180 - 90).toFixed(1)} 50 52)`); if (bar) { bar.style.width = `${Math.min(1, sv) * 100}%`; bar.style.background = lv[2]; }
            nm.textContent = lv[1]; nm.style.color = lv[2]; np.textContent = L('{0} 個/秒', l.nps.toFixed(1)); };
    };

    // what the next rank needs: how many top judgements in a row, and the best the play can still end as
    const totalObjs = counted.length;
    const BY300 = MODE === 0 || MODE === 1; // ranks by the share of 300s (see rankOf)
    const gapInfo = (S) => {
        const c = { ...S.counts, 50: S.counts[50] || 0 }, n = c[300] + c[100] + c[50] + c.MISS, left = totalObjs - n;
        const ratio = BY300 ? (n ? c[300] / n : 1) : S.acc / 100;
        const order = ['D', 'C', 'B', 'A', 'S', 'SS'];
        const cur = S.rank; const nextR = order[order.indexOf(cur) + 1];
        // final rank if every object left is perfect
        let best;
        if (BY300) { const f = { ...c, 300: c[300] + left }; best = rankStd(f); } else { const fa = n + left ? (ratio * n + left) / (n + left) * 100 : 100; best = rankOf(null, fa); }
        let need = null, why = '';
        if (nextR) {
            if (BY300) {
                const th = { SS: 1, S: .9, A: .8, B: .7, C: .6 }[nextR]; const noMissRule = ['S', 'A', 'B'].includes(nextR);
                const relaxed = { A: .9, B: .8 }[nextR];
                if (nextR === 'SS') { need = c[100] + c[50] + c.MISS ? Infinity : 0; why = L('已經有非 300'); }
                else if (nextR === 'S' && c.MISS) { need = Infinity; why = L('已經有 miss'); }
                else { const t = noMissRule && c.MISS && relaxed ? relaxed : th; need = Math.max(1, Math.floor((t * n - c[300]) / (1 - t)) + 1);
                    if (nextR === 'S' && c[50]) need = Math.max(need, Math.ceil(c[50] / .01 - n)); }
            } else {
                const th = { SS: 1, S: MODE === 2 ? .98 : .95, A: MODE === 2 ? .94 : .9, B: MODE === 2 ? .9 : .8, C: MODE === 2 ? .85 : .7 }[nextR];
                if (th >= 1) { need = ratio < 1 ? Infinity : 0; why = L('準確率已經不是 100%'); } else need = Math.max(1, Math.floor((th * n - ratio * n) / (1 - th)) + 1);
            }
            if (need !== Infinity && need > left) { why = L('只剩 {0} 個', left); need = Infinity; }
        }
        return { cur, nextR, need, why, best, left };
    };
    const topName = MODE === 1 ? 'GREAT' : MODE === 2 ? L('接到') : MODE === 3 ? 'MAX' : '300';
    B.next = (el, st, it) => {
        el.classList.add('card'); el.style.cssText += ';padding:.45cqw .8cqw;min-width:12cqw;max-width:21cqw'; // long languages wrap the message
        el.innerHTML = `<div class="lbl">${L('下一個評級')}</div><div class="nxr"><span class="rk a"></span><i>→</i><span class="rk b"></span><b class="tn msg"></b></div><div class="lbl fin"></div>`;
        const a = el.querySelector('.a'), b = el.querySelector('.b'), msg = el.querySelector('.msg'), fin = el.querySelector('.fin'), arrow = el.querySelector('i');
        const paint = (sp, r) => { sp.textContent = rankTxt(r); sp.style.background = rankBg(r); sp.style.webkitBackgroundClip = 'text'; sp.style.backgroundClip = 'text'; };
        let key = '';
        return (S) => { const g = gapInfo(S); const k = [g.cur, g.nextR, g.need, g.best].join(); if (k === key) return; key = k;
            paint(a, g.cur); if (!g.nextR) { b.textContent = ''; arrow.style.display = 'none'; msg.textContent = L('最高評級'); }
            else { arrow.style.display = ''; paint(b, g.nextR); msg.textContent = g.need === Infinity ? (g.why ? L('已不可能（{0}）', g.why) : L('已不可能')) : L('再 {0} 個 {1}', g.need, topName); msg.style.color = g.need === Infinity ? '#fca5a5' : '#e5e7eb'; }
            fin.textContent = L('最後最高可能：{0}', rankTxt(g.best)); };
    };

    // std sliders: heads, ticks (and repeats), ends
    const sliderParts = MODE === 0 ? ev.filter((e) => e.o && e.o.kind === 'slider' && !e.count).map((e) => ({ t: e.jt, k: e.part === 'end' ? 'end' : e.part === 'tick' ? 'tick' : 'head', ok: e.part ? e.hit !== false : e.combo !== 'break' })) : [];
    B.slider = (el) => {
        el.classList.add('card'); el.style.cssText += ';padding:.45cqw .8cqw;min-width:12cqw';
        const rows = [['head', L('滑條頭')], ['tick', L('滑條點')], ['end', L('滑條尾')]];
        el.innerHTML = `<div class="lbl">${L('滑條成功率')}</div>${rows.map(([k, nm]) => `<div class="slr" data-k="${k}"><span>${nm}</span><div class="sbar"><i></i></div><b class="tn"></b></div>`).join('')}`;
        const r = Object.fromEntries(rows.map(([k]) => { const d = el.querySelector(`[data-k="${k}"]`); return [k, { i: d.querySelector('i'), b: d.querySelector('b') }]; }));
        let lastN = -1;
        return (S) => { const n = bsearch(sliderParts, S.t, 't'); if (n === lastN) return; lastN = n; const c = { head: [0, 0], tick: [0, 0], end: [0, 0] };
            for (let k = 0; k < n; k++) { const p = sliderParts[k]; c[p.k][1]++; if (p.ok) c[p.k][0]++; }
            for (const k in c) { const [ok, all] = c[k], pc = all ? ok / all : 1; r[k].i.style.width = `${pc * 100}%`; r[k].i.style.background = pc >= .99 ? '#86efac' : pc >= .95 ? '#fcd34d' : '#f87171'; r[k].b.textContent = all ? `${(pc * 100).toFixed(1)}%` : '—'; r[k].b.title = `${ok}/${all}`; } };
    };

    // cursor (std) or catcher (catch): speed and distance travelled, sampled every 10 ms
    const moveData = (() => {
        const at = MODE === 0 && prep.posAt ? (t) => prep.posAt(t) : MODE === 2 && prep.catcherAt ? (t) => { const c = prep.catcherAt(t); return { x: typeof c === 'number' ? c : c.x, y: 0 }; } : null;
        if (!at) return null; const a = t0 - 1500, b = t1 + 500, n = Math.max(1, Math.floor((b - a) / 10)); const cum = new Float64Array(n + 1); let p = at(a);
        for (let i = 1; i <= n; i++) { const q = at(a + i * 10); const d = Math.hypot(q.x - p.x, q.y - p.y); cum[i] = cum[i - 1] + (d < 600 ? d : 0); p = q; }
        const idx = (t) => Math.max(0, Math.min(n, Math.round((t - a) / 10)));
        return { dist: (t) => cum[idx(t)], speed: (t) => (cum[idx(t)] - cum[idx(t - 100)]) * 10 * rate };
    })();
    B.cursor = (el, st) => {
        el.classList.add('card'); el.style.cssText += ';padding:.45cqw .8cqw';
        const who = MODE === 2 ? L('接盤') : L('游標');
        el.innerHTML = `<div class="lbl">${L('{0}速度', who)}</div><div class="tn" style="font-size:1.6cqw;font-weight:800;line-height:1.1"><span class="v">0</span><small style="font-size:.7cqw;opacity:.7"> px/s</small></div>${st === 'num' ? '' : '<canvas style="width:12cqw;height:2.6cqw;display:block;margin:.2cqw 0"></canvas>'}<div class="lbl">${L('總距離')} <b class="tn d" style="color:#fff"></b></div>`;
        const v = el.querySelector('.v'), d = el.querySelector('.d'), cv = el.querySelector('canvas'); let shown = 0;
        if (!moveData) { v.textContent = '—'; return () => {}; }
        return (S) => { const sp = moveData.speed(S.t); shown = ease(shown, sp, S.dt, 120, S.jumped); v.textContent = Math.round(shown).toLocaleString();
            const px = moveData.dist(S.t); d.textContent = L('{0} px（≈ {1} m）', Math.round(px).toLocaleString(), (px / 512 * .3).toFixed(1));
            if (cv) { const [x, W, H] = fitCanvas(cv); const WIN = 5000; let mx = 2000; const pts = []; for (let k = 0; k <= 60; k++) { const tt = S.t - WIN + (k / 60) * WIN; const s = moveData.speed(tt); pts.push(s); mx = Math.max(mx, s); }
                x.beginPath(); pts.forEach((s, k) => { const px2 = (k / 60) * W, py = H - (s / mx) * (H - 2) - 1; k ? x.lineTo(px2, py) : x.moveTo(px2, py); }); x.strokeStyle = accCol(); x.lineWidth = 1.5; x.stroke(); } };
    };

    // when it was played, mods and score multiplier
    const playedAt = session.replay.playedAt instanceof Date && !isNaN(session.replay.playedAt) ? session.replay.playedAt : null;
    const modList = (modsText.match(/[A-Z][A-Z0-9]/g) || []);
    const multOf = () => { const m = { EZ: .5, NF: .5, HT: .3, HD: 1.06, HR: 1.06, DT: 1.12, NC: 1.12, FL: 1.12, SO: .9 }; return modList.reduce((a, k) => a * (m[k] || 1), 1); };
    B.info = (el, st) => {
        const d = playedAt ? playedAt.toLocaleDateString(undefined, { year: 'numeric', month: '2-digit', day: '2-digit' }) : '—', tm = playedAt ? playedAt.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) : '';
        const mods = modList.length ? modList : ['NM'];
        if (st === 'line') { el.innerHTML = `<div class="infl tn">${d} ${tm} · ${mods.join(' ')} · ×${multOf().toFixed(2)}</div>`; return () => {}; }
        el.classList.add('card'); el.style.cssText += ';padding:.45cqw .8cqw';
        el.innerHTML = `<div class="infc"><span class="lbl">${L('遊玩日期')}</span><b class="tn">${d} <small>${tm}</small></b><span class="lbl">Mods</span><b>${mods.map((m) => `<span class="chip">${m}</span>`).join('')}</b><span class="lbl">${L('分數倍率')}</span><b class="tn">×${multOf().toFixed(2)}</b></div>`;
        return () => {};
    };

    // mania: each column's judgements and long-note success
    const mNotes = MODE === 3 ? prep.notes.filter((n) => n.judge).map((n) => ({ t: n.judgedAt ?? n.time, col: n.col, j: n.judge, ln: n.end != null })).sort((a, b) => a.t - b.t) : [];
    B.mcols = (el, st) => {
        const C = MODE === 3 ? (prep.keys || prep.cols.length) : 4;
        el.classList.add('card'); el.style.cssText += ';padding:.45cqw .7cqw';
        el.innerHTML = `<div style="display:flex;justify-content:space-between;gap:1cqw"><span class="lbl">${L('每軌判定')}</span><span class="lbl">LN <b class="tn ln" style="color:#fff"></b></span></div><div class="mcol" style="--n:${C}">${Array.from({ length: C }, (_, c) => `<div><div class="st"></div><b class="tn"></b><small>${c + 1}</small></div>`).join('')}</div>`;
        const cols = [...el.querySelectorAll('.mcol > div')].map((d) => ({ st: d.querySelector('.st'), b: d.querySelector('b') })), ln = el.querySelector('.ln');
        const ORD = ['MAX', '300', '200', '100', '50', 'MISS']; let lastN = -1;
        return (S) => { const n = bsearch(mNotes, S.t, 't'); if (n === lastN) return; lastN = n;
            const per = Array.from({ length: C }, () => ({ MAX: 0, 300: 0, 200: 0, 100: 0, 50: 0, MISS: 0, n: 0 })); let lnAll = 0, lnOk = 0;
            for (let k = 0; k < n; k++) { const q = mNotes[k]; const p = per[q.col]; if (!p) continue; p[q.j]++; p.n++; if (q.ln) { lnAll++; if (q.j !== 'MISS') lnOk++; } }
            per.forEach((p, c) => { cols[c].st.innerHTML = p.n ? ORD.map((j) => `<i style="flex-grow:${p[j]};background:${JCOL(j)}"></i>`).join('') : ''; const a = p.n ? (p.MAX * 300 + p[300] * 300 + p[200] * 200 + p[100] * 100 + p[50] * 50) / (p.n * 300) : 1; cols[c].b.textContent = `${(a * 100).toFixed(1)}`; cols[c].b.style.color = a >= .97 ? '#e0f2fe' : a >= .93 ? '#fcd34d' : '#fca5a5'; });
            ln.textContent = lnAll ? `${((lnOk / lnAll) * 100).toFixed(1)}%` : '—'; };
    };

    /* mania: each column's hits as thin lines at their timing (Ez2Lazer's hit timing columns, owner 2026-12-20): early
       above the middle line, late below, coloured by judgement, fading over 3 s */
    const mHitsCol = MODE === 3 ? (prep.events || prep.notes).filter((e) => e.judge && e.judge !== 'MISS' && e.hitAt != null)
        .map((e) => ({ t: e.judgedAt ?? e.hitAt, col: e.col, off: e.hitAt - e.time, j: e.judge })).sort((a, b) => a.t - b.t) : [];
    B.mtime = (el) => {
        const C = MODE === 3 ? (prep.keys || prep.cols.length) : 4;
        el.classList.add('card'); el.style.cssText += ';padding:.45cqw .6cqw';
        el.innerHTML = `<div style="display:flex;justify-content:space-between;gap:1cqw"><span class="lbl">${L('每軌判定時間線')}</span><span class="lbl">${L('上早 · 下晚')}</span></div><canvas style="width:100%;min-width:${Math.max(10, C * 2.2)}cqw;height:7cqw;display:block;margin-top:.3cqw"></canvas>`;
        const cv = el.querySelector('canvas'); const span = w[50] || 120; const FADE = 3000;
        return (S) => { const [x, W, H] = fitCanvas(cv);
            const cw = W / C;
            for (let c = 0; c < C; c++) { x.fillStyle = c % 2 ? 'rgba(255,255,255,.04)' : 'rgba(255,255,255,.08)'; x.fillRect(c * cw + 1, 0, cw - 2, H); }
            x.fillStyle = 'rgba(255,255,255,.55)'; x.fillRect(0, H / 2 - .5, W, 1);
            const hi = bsearch(mHitsCol, S.t, 't');
            for (let k = hi - 1; k >= 0; k--) { const h = mHitsCol[k]; const age = S.t - h.t; if (age > FADE) break; if (h.col == null || h.col >= C) continue;
                const y = H / 2 + Math.max(-1, Math.min(1, h.off / span)) * (H / 2 - 1);
                x.globalAlpha = Math.max(0, 1 - age / FADE); x.fillStyle = JCOL(h.j) || '#fff'; x.fillRect(h.col * cw + cw * .12, y - 1, cw * .76, 2); }
            x.globalAlpha = 1; };
    };

    // taiko: don (red) and kat (blue) accuracy, and drumroll / swell hits
    const tHits = MODE === 1 ? (prep.hits || prep.events).filter((e) => e.result).map((e) => ({ t: e.jt ?? e.time, kat: !!e.kat, r: e.result })).sort((a, b) => a.t - b.t) : [];
    const rollHits = MODE === 1 ? [...(prep.rolls || []), ...(prep.swells || [])].flatMap((r) => r.hits || []).sort((a, b) => a - b) : [];
    B.tkat = (el) => {
        el.classList.add('card'); el.style.cssText += ';padding:.45cqw .8cqw';
        el.innerHTML = `<div class="tkg">${[['don', L('咚'), '#f0525a'], ['kat', L('咔'), '#4ba3d4']].map(([k, nm, c]) => `<div class="${k}"><span class="dot" style="background:${c}">${nm}</span><b class="tn a"></b><small class="tn n"></small></div>`).join('')}<div class="roll"><span class="dot" style="background:#fbbf24">${L('連')}</span><b class="tn a"></b><small>${L('連打')}</small></div></div>`;
        const q = (s) => el.querySelector(s); let lastN = -1;
        return (S) => { const n = bsearch(tHits, S.t, 't'); const rn = bsearch(rollHits, S.t); const key = n * 1e6 + rn; if (key === lastN) return; lastN = key;
            const c = { don: [0, 0, 0], kat: [0, 0, 0] }; for (let k = 0; k < n; k++) { const h = tHits[k]; const p = c[h.kat ? 'kat' : 'don']; p[0]++; if (h.r === '300') p[1]++; else if (h.r === '100') p[2]++; }
            for (const k of ['don', 'kat']) { const [all, g, o] = c[k]; q(`.${k} .a`).textContent = all ? `${(((g + o * .5) / all) * 100).toFixed(2)}%` : '—'; q(`.${k} .n`).textContent = `${all - g - o ? `${all - g - o} miss · ` : ''}${L('{0} 個', all)}`; }
            q('.roll .a').textContent = rn; };
    };

    // catch: fruits, drops and droplets caught
    const cNotes = MODE === 2 ? prep.notes.filter((n) => n.kind !== 'banana').map((n) => ({ t: n.time, k: n.kind === 'fruit' ? 'fruit' : n.kind === 'tiny' ? 'tiny' : 'drop', ok: !!n.caught })) : [];
    B.cfruit = (el, st) => {
        el.classList.add('card'); el.style.cssText += ';padding:.45cqw .8cqw';
        const rows = [['fruit', L('水果'), '#fda4af'], ['drop', L('水滴'), '#86efac'], ['tiny', L('小水滴'), '#fde68a']];
        if (st !== 'rings') el.style.minWidth = '13cqw';
        el.innerHTML = st === 'rings' ? `<div class="cfr">${rows.map(([k, nm, c]) => `<div data-k="${k}" style="color:${c}">${ringSvg('')}<b class="tn"></b><small>${nm}</small></div>`).join('')}</div>`
            : `<div class="lbl">${L('接取率')}</div>${rows.map(([k, nm, c]) => `<div class="slr" data-k="${k}"><span style="color:${c}">${nm}</span><div class="sbar"><i style="background:${c}"></i></div><b class="tn"></b></div>`).join('')}`;
        const r = Object.fromEntries(rows.map(([k]) => { const d = el.querySelector(`[data-k="${k}"]`); return [k, { i: d.querySelector('i'), arc: d.querySelector('.arc'), b: d.querySelector('b') }]; })); let lastN = -1;
        return (S) => { const n = bsearch(cNotes, S.t, 't'); if (n === lastN) return; lastN = n; const c = { fruit: [0, 0], drop: [0, 0], tiny: [0, 0] };
            for (let k = 0; k < n; k++) { const p = cNotes[k]; c[p.k][1]++; if (p.ok) c[p.k][0]++; }
            for (const k in c) { const [ok, all] = c[k], pc = all ? ok / all : 1; if (r[k].i) r[k].i.style.width = `${pc * 100}%`; if (r[k].arc) r[k].arc.setAttribute('stroke-dashoffset', (106.8 * (1 - pc)).toFixed(2)); r[k].b.textContent = all ? `${(pc * 100).toFixed(pc === 1 ? 0 : 1)}%` : '—'; } };
    };

    css += `
    .vny{display:flex;align-items:center;gap:.9cqw;background:var(--cardbg);border:var(--cardline);border-radius:5cqw .9cqw .9cqw 5cqw;padding:.45cqw 1.2cqw .45cqw .45cqw;backdrop-filter:var(--blur);box-shadow:var(--cardshadow)}
    .vny.only{background:none;border:0;box-shadow:none;padding:0;backdrop-filter:none}
    .vny .disc{width:6.5cqw;height:6.5cqw;border-radius:50%;background:repeating-radial-gradient(circle,#111 0 .12cqw,#1d1d24 .12cqw .26cqw);display:grid;place-items:center;box-shadow:0 0 0 .15cqw rgba(255,255,255,.12),0 .3cqw 1cqw rgba(0,0,0,.5)}
    .vny .disc i{width:46%;height:46%;border-radius:50%;box-shadow:0 0 0 .2cqw rgba(0,0,0,.6);position:relative}
    .vny .disc i::after{content:"";position:absolute;inset:42%;border-radius:50%;background:#0c0c10}
    .vny .vt{display:grid;gap:.1cqw;max-width:16cqw}.vny .vt b{font-size:1cqw;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.vny .vt span{font-size:.75cqw;opacity:.75;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.vny .vt small{font-size:.7cqw;opacity:.6}
    .brk{position:relative;width:7cqw;height:7cqw;color:var(--acc);transition:opacity .3s}.brk svg{width:100%;height:100%}.brk>div{position:absolute;inset:0;display:grid;place-content:center;text-align:center;color:#fff}.brk b{font-size:2.4cqw;line-height:1}.brk small{font-size:.7cqw;opacity:.7}
    .brkb{min-width:13cqw;padding:.45cqw .8cqw;transition:opacity .3s}.brkb b{font-size:1.8cqw;display:block}.brkb .bb{height:.3cqw;background:rgba(255,255,255,.15);border-radius:.2cqw;overflow:hidden}.brkb .bb i{display:block;height:100%;background:var(--acc)}
    .sbar{height:.35cqw;background:rgba(255,255,255,.13);border-radius:.2cqw;overflow:hidden;margin:.25cqw 0}.sbar i{display:block;height:100%;border-radius:.2cqw;transition:width .25s}
    .slr{display:grid;grid-template-columns:4.2cqw 1fr 3.4cqw;align-items:center;gap:.5cqw;font-size:.75cqw}.slr b{text-align:right;font-size:.8cqw}.slr .sbar{margin:0}
    .nxr{display:flex;align-items:center;gap:.5cqw;margin:.15cqw 0}.nxr .rk{font-size:2cqw;font-weight:900;color:transparent;line-height:1}.nxr i{font-style:normal;opacity:.6}.nxr .msg{font-size:.9cqw;margin-left:.3cqw;max-width:12cqw;line-height:1.15}
    .infc{display:grid;grid-template-columns:auto auto;gap:.2cqw .8cqw;align-items:center}.infc b{font-size:.9cqw}.infc small{opacity:.65;font-size:.75cqw}.infl{font-size:.85cqw;opacity:.85;text-shadow:0 0 .5cqw rgba(0,0,0,.8)}
    .mcol{display:grid;grid-template-columns:repeat(var(--n),2.3cqw);gap:.3cqw;margin-top:.3cqw}.mcol>div{display:grid;justify-items:center;gap:.1cqw}.mcol .st{width:1.1cqw;height:5cqw;border-radius:.25cqw;background:rgba(255,255,255,.1);display:flex;flex-direction:column-reverse;overflow:hidden}.mcol .st i{display:block;min-height:0}.mcol b{font-size:.62cqw}.mcol small{font-size:.55cqw;opacity:.55}
    .tkg{display:grid;gap:.3cqw}.tkg>div{display:grid;grid-template-columns:1.6cqw auto 1fr;align-items:center;gap:.5cqw}.tkg .dot{width:1.6cqw;height:1.6cqw;border-radius:50%;display:grid;place-items:center;font-size:.75cqw;font-weight:800;box-shadow:inset 0 0 0 .15cqw rgba(255,255,255,.85)}.tkg b{font-size:1.15cqw}.tkg small{font-size:.65cqw;opacity:.65;text-align:right}
    .cfr{display:flex;gap:.8cqw}.cfr>div{position:relative;width:4.6cqw;display:grid;justify-items:center}.cfr svg{width:4.6cqw;height:4.6cqw}.cfr b{position:absolute;top:1.7cqw;font-size:.85cqw;color:#fff}.cfr small{font-size:.65cqw;margin-top:.15cqw}
    `;

    css += `
    .tal{display:grid;grid-template-columns:auto 1fr auto;align-items:end;gap:.8cqw}.tal b{display:block;font-size:1.7cqw;line-height:1.05}.tal .tot{align-self:end}
    .tal .bk{opacity:0;transition:opacity .3s;color:#fde68a}.tal .bk.on{opacity:1;animation:hdbk 1s ease-in-out infinite}.tal .bk .lbl{color:#fde68a}
    @keyframes hdbk{50%{transform:scale(1.06)}}
    .brkb .bh{display:flex;align-items:baseline;gap:.5cqw}.brkb .bh b{font-size:1.8cqw}
    .mfan{display:flex}.mfan i{display:block;margin-left:calc(var(--k) * 0 - 1.1cqw);transform:rotate(calc((var(--k) - (var(--n) - 1) / 2) * 7deg)) translateY(calc(var(--k) * 0cqw));filter:drop-shadow(0 .2cqw .4cqw rgba(0,0,0,.6))}.mfan i:first-child{margin-left:0}
    .mname{display:grid;gap:.3cqw}.mname>div{display:flex;align-items:center;gap:.5cqw}.mname b{font-size:.9cqw}
    .mcol2{display:flex;flex-wrap:wrap;gap:.3cqw;max-width:26cqw}.mcol2 span{display:flex;align-items:center;gap:.5cqw;padding:.25cqw .9cqw .25cqw .25cqw;border-radius:2cqw;background:color-mix(in srgb,var(--c) 22%,rgba(12,13,22,.85));border:.12cqw solid var(--c);font-size:1.05cqw;font-weight:600}
    .mcol2 b{background:var(--c);color:#111;border-radius:2cqw;padding:.08cqw .55cqw;font-size:1.05cqw}
    `;
    const NEW = [
        { id: 'spec', name: L('音樂頻譜'), cat: 'deco', styles: [['bars', L('長條')], ['ring', L('圓環')], ['mirror', L('上下對稱')], ['led', L('LED 格子')], ['curve', L('平滑曲線')], ['cover', L('封面＋圓環')]] },
        { id: 'vinyl', name: L('旋轉唱片'), cat: 'deco', styles: [['disc', L('唱片＋歌名')], ['only', L('只有唱片')]] },
        { id: 'brk', name: L('休息倒數'), cat: 'map', styles: [['ring', L('圓圈')], ['bar', L('卡片＋難度曲線')]] },
        { id: 'prog', name: L('進度條＋失誤標記'), cat: 'map', styles: [['bar', L('細長條')], ['card', L('卡片＋難度曲線')], ['curve', L('難度曲線＋標記')]] },
        { id: 'cgraph', name: L('combo 圖'), cat: 'stats', styles: [['area', L('面積圖')]] },
        { id: 'scatter', name: L('打擊位置分布'), cat: 'stats', modes: [0], styles: [['dots', L('圓圈散點')]] },
        { id: 'minifield', name: L('迷你遊戲區'), cat: 'stats', modes: [0, 2], styles: [['field', L('小地圖')]] },
        { id: 'sect', name: L('段落難度'), cat: 'map', styles: [['gauge', L('儀表')], ['bar', L('長條')]] },
        { id: 'next', name: L('下一個評級'), cat: 'score', styles: [['card', L('卡片')]] },
        { id: 'slider', name: L('滑條成功率'), cat: 'stats', modes: [0], styles: [['bars', L('長條')]] },
        { id: 'cursor', name: L('游標速度與距離'), cat: 'stats', modes: [0, 2], styles: [['chart', L('數字＋折線')], ['num', L('只有數字')]] },
        { id: 'info', name: L('日期、Mod、倍率'), cat: 'player', styles: [['card', L('卡片')], ['line', L('一行文字')]] },
        { id: 'mcols', name: L('每軌判定與 LN'), cat: 'stats', modes: [3], styles: [['bars', L('每軌色條')]] },
        { id: 'mtime', name: L('每軌判定時間線'), cat: 'stats', modes: [3], styles: [['lines', L('細線')]] },
        { id: 'tkat', name: L('咚/咔準確率與連打'), cat: 'stats', modes: [1], styles: [['card', L('卡片')]] },
        { id: 'cfruit', name: L('水果接取率'), cat: 'stats', modes: [2], styles: [['bars', L('長條')], ['rings', L('圓圈')]] },
    ];
    PARTS.splice(PARTS.findIndex((p) => p.id === 'text'), 0, ...NEW);
    // user 2026-12-04: no combo milestone, no big FULL COMBO; mods and custom text get more styles
    PARTS.splice(PARTS.findIndex((p) => p.id === 'mile'), 1);
    PARTS.find((p) => p.id === 'fc').styles = [['tag', L('小標籤')]];
    PARTS.find((p) => p.id === 'mods').styles = [['skin', L('皮膚圖示')], ['fan', L('皮膚圖示（扇形疊放）')], ['name', L('圖示＋全名')], ['color', L('彩色分類膠囊')], ['text', L('文字膠囊')]];
    PARTS.find((p) => p.id === 'text').styles = [['card', L('卡片')], ['plain', L('純文字')], ['outline', L('描邊字')], ['neon', L('霓虹燈')], ['banner', L('橫幅')]];
    delete PRESETS['直播風'].on.mile; PRESETS['比賽風'].on.fc = 'tag';
    Object.assign(POS, { spec: { cx: 50, b: 6 }, vinyl: { l: 1.2, b: 14 }, brk: { cx: 50, t: 40 }, prog: { cx: 50, b: .6 }, cgraph: { r: 1.2, t: 60 }, scatter: { r: 1.2, t: 50 }, minifield: { r: 1.2, b: 14 },
        sect: { r: 1.2, t: 40 }, next: { r: 1.2, t: 28 }, slider: { l: 1.2, t: 60 }, cursor: { l: 1.2, t: 70 }, info: { l: 1.2, t: 12 }, mcols: { r: 1.2, t: 48 }, mtime: { r: 1.2, t: 30 }, tkat: { r: 1.2, t: 48 }, cfruit: { r: 1.2, t: 48 } });
    // every tosu-like style goes through the part's own builder name
    for (const id of Object.keys(TB)) { const own = B[id]; B[id] = (el, st, it) => (TB[id][st] ? TB[id][st](el, st, it) : own(el, st, it)); }
    // the moments that are usually empty get a still picture in the editor's thumbnails
    for (const id of ['pop', 'el', 'mile', 'fc']) { const own = B[id]; B[id] = (el, st, it) => {
        const up = own(el, st, it);
        if (!(it && it.thumb) || (id === 'el' && st === 'ms')) return up;
        const fx = { pop: () => { el.querySelector('.popz').innerHTML = `<div class="pp1" style="transform:translate(-50%,-50%);color:${JC[100]};font-size:2.4cqw;text-shadow:0 0 .8cqw ${JC[100]}">100</div>`; },
            el: () => { const b = el.querySelector('.elbig'); b.textContent = 'EARLY'; b.style.opacity = 1; b.style.color = '#93c5fd'; },
            mile: () => { const m = el.querySelector('.mile'); m.textContent = '300'; m.style.opacity = .95; },
            fc: () => { el.querySelectorAll('span').forEach((s) => { s.style.opacity = 1; }); const tg = el.querySelector('.tag'); if (tg) { tg.classList.remove('broke'); tg.textContent = L('FC 中'); } } }[id];
        fx(); return () => {};
    }; }
    PARTS.find((p) => p.id === 'player').styles.push(['banner', L('背景橫幅卡')], ['stats', L('彩色數據卡')]);
    PARTS.find((p) => p.id === 'acc').styles.push(['bar', L('評級＋判定比例條')], ['mono', L('等寬大字＋pp')], ['slots', L('目前／最高可能／最低可能')]);
    PARTS.find((p) => p.id === 'combo').styles.push(['mono', L('等寬「現在/最大」')]);
    PARTS.find((p) => p.id === 'judg').styles.push(['underline', L('大數字＋色線')], ['xunit', L('數字＋x100 單位')], ['mono', L('等寬彩色＋sb')], ['list', L('數據清單')]);
    PARTS.find((p) => p.id === 'he').styles.push(['hist', L('UR 分布圖')], ['visual', L('彩虹區間＋次數')], ['stack', L('粗彩條＋三角')], ['glow', L('發光條＋UR')]);
    PARTS.find((p) => p.id === 'keys').styles.push(['bpm', L('軌跡＋每鍵 BPM')], ['count', L('極簡計數')], ['lane', L('橫排每鍵次數')]);
    PARTS.find((p) => p.id === 'map').styles.push(['banner', L('背景橫幅＋彩色方塊')], ['labels', L('背景＋彩色底線')], ['pill', L('白色膠囊')], ['overlay', L('大背景卡')], ['strain', L('背景＋難度曲線')], ['mini', L('時間圈＋標題')]);
    PARTS.find((p) => p.id === 'pp').styles.push(['strip', L('長條＋評級＋判定')], ['box', L('白框＋長色線')], ['pill', L('主題色膠囊＋方塊')], ['bgpill', L('背景膠囊')], ['graph', L('pp 折線圖')]);
    PARTS.find((p) => p.id === 'el').styles.push(['ms', L('字＋毫秒')]);
    PARTS.splice(PARTS.findIndex((p) => p.id === 'text'), 0, { id: 'time', name: L('剩餘時間'), styles: [['big', L('大字倒數')], ['ring', L('圓圈')]] });
    PARTS.find((p) => p.id === 'time').styles.push(['all', L('時間＋曲線＋休息')]);
    // osu!catch: no hit timing, so no UR; stable's colour meter in its place (B.he)
    if (MODE === 2) Object.assign(PARTS.find((p) => p.id === 'he'), { name: L('接取顏色條'), styles: [['colour', L('stable 的顏色方塊')]] });
    POS.time = { r: 1.2, b: 12 };
    PRESETS['tosu 風'] = { on: { map: 'strain', pp: 'strip', acc: 'mono', judg: 'xunit', he: 'visual', keys: 'bpm', combo: 'mono', player: 'banner', lb: 'cards', el: 'ms' },
        pos: { map: { l: 1.2, b: 2.4 }, pp: { cx: 50, t: 1.5 }, acc: { r: 1.2, t: 2 }, judg: { r: 1.2, t: 17 }, keys: { r: 1.2, t: 30 }, combo: { r: 1.2, b: 2.4 }, player: { l: 1.2, t: 2 }, lb: { l: 1.2, t: 26 }, el: { cx: 50, b: 14 }, he: { cx: 50, b: 2 } } };


    // ---------- look-wide styles (state.theme): one design across every part ----------
    const THEMES = ['neon', 'bold', 'soft', 'arcade', 'line', 'pop', 'wa', 'cyber', 'term', 'vapor'];
    css += `
    /* 霓虹: dark glass, a thin glowing accent edge, glowing numbers */
    :host(.th-neon) .card { background: linear-gradient(160deg, rgba(10,12,30,.8), rgba(4,5,14,.72)); border: 1px solid rgba(var(--acc-a),.5); border-radius: .35cqw;
        box-shadow: 0 0 1.2cqw rgba(var(--acc-a),.28), inset 0 0 1.4cqw rgba(var(--acc-a),.1); backdrop-filter: blur(8px); }
    :host(.th-neon) .card::after { border-radius: .35cqw; }
    :host(.th-neon) .lbl { color: var(--acc); letter-spacing: .22cqw; text-shadow: 0 0 .5cqw rgba(var(--acc-a),.7); }
    :host(.th-neon) .tn, :host(.th-neon) .cn { text-shadow: 0 0 .45cqw rgba(var(--acc-a),.75), 0 0 1.4cqw rgba(var(--acc-a),.3); }
    :host(.th-neon) .jr { background: rgba(6,8,22,.75); border-radius: .25cqw; border-left: 0; box-shadow: inset .22cqw 0 0 var(--c), inset 0 0 .9cqw -.2cqw var(--c); }
    :host(.th-neon) .jr b, :host(.th-neon) .jr span { text-shadow: 0 0 .5cqw var(--c); }
    :host(.th-neon) .lr { background: rgba(6,8,22,.72); border-radius: .25cqw; border: 1px solid rgba(255,255,255,.06); }
    :host(.th-neon) .lr.me { background: linear-gradient(90deg, rgba(var(--acc-a),.42), rgba(var(--acc-a),.05)); border-color: rgba(var(--acc-a),.8); box-shadow: 0 0 1cqw rgba(var(--acc-a),.45); }
    :host(.th-neon) .key { border-radius: .25cqw; border-color: rgba(var(--acc-a),.5); background: rgba(6,8,22,.78); }
    :host(.th-neon) .key.down { background: var(--kc); border-color: var(--kc); box-shadow: 0 0 1.4cqw var(--kc), 0 0 .3cqw #fff; }
    :host(.th-neon) .trail, :host(.th-neon) .vtrail { border-radius: .2cqw; }
    :host(.th-neon) .trail i, :host(.th-neon) .vtrail i { box-shadow: 0 0 .5cqw var(--kc); }
    :host(.th-neon) .tag { border-radius: .2cqw; background: rgba(6,8,22,.7); color: #5eead4; border: 1px solid #5eead4; box-shadow: 0 0 .6cqw rgba(94,234,212,.55); text-shadow: 0 0 .4cqw #5eead4; }
    :host(.th-neon) .tag.broke { color: #fda4af; border-color: #fb7185; box-shadow: 0 0 .6cqw rgba(251,113,133,.55); text-shadow: 0 0 .4cqw #fb7185; }
    :host(.th-neon) .mapc .cov::after { background: linear-gradient(90deg, rgba(6,8,22,.94), rgba(6,8,22,.3)); }
    /* 粗體轉播: a broadcast lower third: square blocks, solid dark, a bright stripe, heavy italic numbers */
    :host(.th-bold) .card { background: rgba(10,10,13,.9); border: 0; border-radius: 0; backdrop-filter: none; box-shadow: inset .32cqw 0 0 var(--acc), 0 .5cqw 1.4cqw rgba(0,0,0,.45); }
    :host(.th-bold) .card::after { border-radius: 0; }
    :host(.th-bold) .lbl { color: var(--acc); letter-spacing: .12cqw; font-weight: 800; font-size: .68cqw; }
    :host(.th-bold) .tn, :host(.th-bold) .cn { font-weight: 800; font-style: italic; }
    :host(.th-bold) .jr { border-radius: 0; background: rgba(10,10,13,.88); border-left-width: .42cqw; }
    :host(.th-bold) .jr span { font-size: .78cqw; letter-spacing: .05cqw; }
    :host(.th-bold) .lr { border-radius: 0; background: rgba(10,10,13,.85); font-weight: 700; }
    :host(.th-bold) .lr.me { background: var(--acc); color: #111; }
    :host(.th-bold) .lr.me .pos, :host(.th-bold) .lr.me .sc { color: rgba(0,0,0,.72); }
    :host(.th-bold) .key { border-radius: 0; border: 0; background: rgba(10,10,13,.88); box-shadow: inset 0 -.22cqw 0 rgba(255,255,255,.22); }
    :host(.th-bold) .key.down { background: var(--kc); box-shadow: none; }
    :host(.th-bold) .trail, :host(.th-bold) .vtrail, :host(.th-bold) .trail i, :host(.th-bold) .vtrail i, :host(.th-bold) .beats i { border-radius: 0; }
    :host(.th-bold) .tag { border-radius: 0; background: var(--acc); color: #111; font-style: italic; font-size: .8cqw; }
    :host(.th-bold) .tag.broke { background: #ef4444; color: #fff; }
    :host(.th-bold) .mapc .cov::after { background: linear-gradient(90deg, rgba(10,10,13,.95), rgba(10,10,13,.35)); }
    /* 柔光: big rounded frosted glass, soft pink-violet-blue gradients */
    :host(.th-soft) .card { background: linear-gradient(150deg, rgba(255,255,255,.17), rgba(255,255,255,.05)); border: 1px solid rgba(255,255,255,.26); border-radius: 1.3cqw;
        backdrop-filter: blur(18px) saturate(1.4); box-shadow: 0 .6cqw 2cqw rgba(10,6,30,.35), inset 0 1px 0 rgba(255,255,255,.35); }
    :host(.th-soft) .card::after { border-radius: 1.3cqw; }
    :host(.th-soft) .lbl { color: rgba(255,255,255,.78); letter-spacing: .06cqw; text-transform: none; font-size: .7cqw; font-weight: 600; }
    :host(.th-soft) .jr { border-radius: 2cqw; border-left: 0; background: rgba(255,255,255,.1); backdrop-filter: blur(12px); padding-left: 1.6cqw; }
    :host(.th-soft) .jr::after { content: ""; position: absolute; left: .6cqw; top: 50%; width: .5cqw; height: .5cqw; border-radius: 50%; background: var(--c); transform: translateY(-50%); box-shadow: 0 0 .5cqw var(--c); }
    :host(.th-soft) .lr { border-radius: 2cqw; background: rgba(255,255,255,.1); backdrop-filter: blur(12px); }
    :host(.th-soft) .lr.me { background: linear-gradient(90deg, #f9a8d4, #c4b5fd 55%, #93c5fd); color: #1e1533; }
    :host(.th-soft) .lr.me .pos, :host(.th-soft) .lr.me .sc { color: rgba(30,21,51,.7); }
    :host(.th-soft) .key { border-radius: 1cqw; background: rgba(255,255,255,.12); border-color: rgba(255,255,255,.3); }
    :host(.th-soft) .key.down { background: var(--kc); border-color: var(--kc); color: #1e1533; }
    :host(.th-soft) .trail, :host(.th-soft) .vtrail { border-radius: 1cqw; }
    :host(.th-soft) .trail i, :host(.th-soft) .vtrail i { border-radius: 1cqw; }
    :host(.th-soft) .tag { border-radius: 2cqw; background: linear-gradient(90deg, #f9a8d4, #a5b4fc); color: #1e1533; }
    :host(.th-soft) .tag.broke { background: linear-gradient(90deg, #fda4af, #fca5a5); }
    :host(.th-soft) .mapc .cov::after { background: linear-gradient(90deg, rgba(30,20,50,.75), rgba(30,20,50,.1)); }
    /* 復古街機: pixel font, scanlines, square thick frames with a hard pixel shadow */
    :host(.th-arcade) .card { background: repeating-linear-gradient(0deg, rgba(255,255,255,.045) 0 1px, transparent 1px 3px), #0d0221; border: .2cqw solid var(--acc); border-radius: 0;
        backdrop-filter: none; box-shadow: .35cqw .35cqw 0 rgba(var(--acc-a),.45); }
    :host(.th-arcade) .card::after { border-radius: 0; }
    :host(.th-arcade) .lbl { color: var(--acc); letter-spacing: .08cqw; font-size: .55cqw; }
    :host(.th-arcade) .tn, :host(.th-arcade) .cn { text-shadow: .15cqw .15cqw 0 rgba(0,0,0,.85); }
    :host(.th-arcade) .jr { border-radius: 0; background: #0d0221; border: .14cqw solid var(--c); box-shadow: .22cqw .22cqw 0 rgba(0,0,0,.6); }
    :host(.th-arcade) .jr span { font-size: .6cqw; }
    :host(.th-arcade) .lr { border-radius: 0; background: rgba(13,2,33,.88); border: .1cqw solid rgba(255,255,255,.12); font-size: .66cqw; }
    :host(.th-arcade) .lr.me { background: var(--acc); color: #0d0221; border-color: var(--acc); }
    :host(.th-arcade) .lr.me .pos, :host(.th-arcade) .lr.me .sc { color: rgba(13,2,33,.75); }
    :host(.th-arcade) .lr.me *, :host(.th-arcade) .tag, :host(.th-arcade) .key.down * { text-shadow: none; }
    :host(.th-arcade) .key { border-radius: 0; border: .14cqw solid rgba(255,255,255,.5); background: #0d0221; }
    :host(.th-arcade) .key.down { background: var(--kc); border-color: #fff; box-shadow: none; }
    :host(.th-arcade) .trail, :host(.th-arcade) .vtrail, :host(.th-arcade) .trail i, :host(.th-arcade) .vtrail i, :host(.th-arcade) .beats i { border-radius: 0; }
    :host(.th-arcade) .tag { border-radius: 0; background: var(--acc); color: #0d0221; font-size: .6cqw; box-shadow: .18cqw .18cqw 0 rgba(0,0,0,.7); }
    :host(.th-arcade) .tag.broke { background: #ff3864; color: #fff; }
    :host(.th-arcade) .mapc .cov::after { background: linear-gradient(90deg, rgba(13,2,33,.95), rgba(13,2,33,.3)); }
    /* 極簡線條: no boxes, hairlines, big light numbers */
    :host(.th-line) .card { background: transparent; border: 0; border-bottom: 1px solid rgba(255,255,255,.4); border-radius: 0; backdrop-filter: none; box-shadow: none; text-shadow: 0 1px .5cqw rgba(0,0,0,.7); }
    :host(.th-line) .card::after { border-radius: 0; border-width: 0 0 1px; box-shadow: none; }
    :host(.th-line) .lbl { color: rgba(255,255,255,.7); letter-spacing: .32cqw; font-weight: 500; }
    :host(.th-line) .tn, :host(.th-line) .cn { font-weight: 300; text-shadow: 0 1px .5cqw rgba(0,0,0,.7); }
    :host(.th-line) .jr { border-radius: 0; background: transparent; border-left: 1px solid var(--c); text-shadow: 0 1px .4cqw rgba(0,0,0,.8); }
    :host(.th-line) .jr span { font-weight: 500; letter-spacing: .08cqw; }
    :host(.th-line) .lr { border-radius: 0; background: transparent; border-bottom: 1px solid rgba(255,255,255,.14); text-shadow: 0 1px .4cqw rgba(0,0,0,.8); }
    :host(.th-line) .lr.me { background: linear-gradient(90deg, rgba(255,255,255,.16), transparent); border-bottom-color: #fff; }
    :host(.th-line) .key { border-radius: .2cqw; background: transparent; border-color: rgba(255,255,255,.45); }
    :host(.th-line) .key.down { background: #fff; border-color: #fff; color: #111; box-shadow: none; }
    :host(.th-line) .key.down small { color: rgba(0,0,0,.6); }
    :host(.th-line) .trail, :host(.th-line) .vtrail { background: none; }
    :host(.th-line) .tag { border-radius: 0; background: transparent; color: #fff; border: 1px solid rgba(255,255,255,.7); font-weight: 500; letter-spacing: .1cqw; }
    :host(.th-line) .tag.broke { color: #fca5a5; border-color: #fca5a5; }
    /* 漫畫普普: comic lettering, thick black outlines, halftone dots, an offset black shadow */
    :host(.th-pop) { --ink: #111; }
    :host(.th-pop) .card { background: radial-gradient(rgba(0,0,0,.22) 22%, transparent 24%) 0 0 / .55cqw .55cqw, var(--acc); border: .22cqw solid var(--ink); border-radius: .45cqw;
        backdrop-filter: none; box-shadow: .42cqw .42cqw 0 var(--ink); }
    :host(.th-pop) .card::after { border-radius: .45cqw; }
    :host(.th-pop) .lbl { color: #fff; letter-spacing: .1cqw; font-size: .8cqw; text-shadow: .1cqw .1cqw 0 var(--ink); }
    :host(.th-pop) .tn, :host(.th-pop) .cn, :host(.th-pop) b { letter-spacing: .05cqw; text-shadow: .12cqw .12cqw 0 var(--ink), -.06cqw -.06cqw 0 var(--ink), .06cqw -.06cqw 0 var(--ink), -.06cqw .06cqw 0 var(--ink); }
    :host(.th-pop) .dim { color: rgba(255,255,255,.85); }
    :host(.th-pop) .jr { border-radius: .35cqw; background: #1c1c1c; border: .18cqw solid var(--ink); box-shadow: .25cqw .25cqw 0 var(--c); }
    :host(.th-pop) .jr span { font-size: .85cqw; letter-spacing: .06cqw; }
    :host(.th-pop) .lr { border-radius: .35cqw; background: #1c1c1c; border: .16cqw solid var(--ink); font-size: .85cqw; letter-spacing: .04cqw; }
    :host(.th-pop) .lr.me { background: #ffd60a; color: var(--ink); box-shadow: .25cqw .25cqw 0 var(--ink); }
    :host(.th-pop) .lr.me .pos, :host(.th-pop) .lr.me .sc, :host(.th-pop) .lr.me b { color: var(--ink); text-shadow: none; }
    :host(.th-pop) .key { border-radius: .35cqw; border: .16cqw solid var(--ink); background: #fff; color: var(--ink); box-shadow: .18cqw .18cqw 0 var(--ink); }
    :host(.th-pop) .key b { text-shadow: none; } :host(.th-pop) .key small { color: #555; font-family: "Segoe UI", system-ui, sans-serif; font-weight: 700; text-shadow: none; }
    :host(.th-pop) .key.down { background: var(--kc); transform: translate(.18cqw, .18cqw); box-shadow: none; }
    :host(.th-pop) .tag { border-radius: .3cqw; background: #ffd60a; color: var(--ink); border: .16cqw solid var(--ink); transform: rotate(-4deg); font-size: .85cqw; letter-spacing: .06cqw; box-shadow: .15cqw .15cqw 0 var(--ink); }
    :host(.th-pop) .tag.broke { background: #ff4d6d; color: #fff; }
    :host(.th-pop) .mapc .cov::after { background: linear-gradient(90deg, rgba(17,17,17,.85), rgba(17,17,17,.1)); }
    /* 和風: indigo-dyed cards, a thin gold line, mincho lettering, a vermilion seal */
    :host(.th-wa) .card { background: repeating-linear-gradient(90deg, rgba(255,255,255,.025) 0 2px, transparent 2px 7px), linear-gradient(170deg, #22304d, #151d31); border: 1px solid rgba(201,164,92,.75);
        border-radius: .2cqw; backdrop-filter: none; box-shadow: inset 0 0 0 .18cqw rgba(21,29,49,1), inset 0 0 0 .24cqw rgba(201,164,92,.35), 0 .5cqw 1.4cqw rgba(0,0,0,.4); }
    :host(.th-wa) .card::after { border-radius: .2cqw; }
    :host(.th-wa) .lbl { color: #c9a45c; letter-spacing: .2cqw; }
    :host(.th-wa) .jr { border-radius: .15cqw; background: #182238; border-left: .25cqw solid var(--c); box-shadow: inset 0 -1px 0 rgba(201,164,92,.25); }
    :host(.th-wa) .lr { border-radius: .15cqw; background: rgba(24,34,56,.9); box-shadow: inset 0 -1px 0 rgba(201,164,92,.2); }
    :host(.th-wa) .lr.me { background: linear-gradient(90deg, #b8392b, #d94a38); }
    :host(.th-wa) .key { border-radius: .15cqw; background: #182238; border-color: rgba(201,164,92,.6); }
    :host(.th-wa) .key.down { background: var(--kc); border-color: #c9a45c; box-shadow: none; }
    :host(.th-wa) .tag { border-radius: .15cqw; background: #d94a38; color: #fff4e6; transform: rotate(-3deg); box-shadow: 0 0 0 .1cqw rgba(255,244,230,.5) inset; }
    :host(.th-wa) .tag.broke { background: #5b6478; }
    :host(.th-wa) .mapc .cov::after { background: linear-gradient(90deg, rgba(21,29,49,.95), rgba(21,29,49,.3)); }
    /* 賽博龐克: cut corners, warning yellow, a split cyan / red glitch on the numbers */
    :host(.th-cyber) .card { background: linear-gradient(135deg, rgba(10,10,18,.94), rgba(18,14,30,.9)); border: 0; border-radius: 0; backdrop-filter: none; box-shadow: none;
        border-top: .18cqw solid var(--acc); clip-path: polygon(0 0, calc(100% - 1cqw) 0, 100% 1cqw, 100% 100%, 1cqw 100%, 0 calc(100% - 1cqw)); }
    :host(.th-cyber) .card::after { border-radius: 0; }
    :host(.th-cyber) .lbl { color: var(--acc); letter-spacing: .25cqw; font-weight: 700; }
    :host(.th-cyber) .tn, :host(.th-cyber) .cn { font-weight: 700; text-shadow: -.09cqw 0 rgba(0,240,255,.85), .09cqw 0 rgba(255,0,60,.85); }
    :host(.th-cyber) .lr .sc, :host(.th-cyber) .lr .pos, :host(.th-cyber) .key small, :host(.th-cyber) .mapc .tn, :host(.th-cyber) .mapc small, :host(.th-cyber) .dim .tn { text-shadow: none; }
    :host(.th-cyber) .jr { border-radius: 0; background: rgba(10,10,18,.92); border-left: .3cqw solid var(--c); clip-path: polygon(0 0, 100% 0, 100% calc(100% - .5cqw), calc(100% - .5cqw) 100%, 0 100%); }
    :host(.th-cyber) .lr { border-radius: 0; background: rgba(10,10,18,.9); clip-path: polygon(0 0, 100% 0, 100% calc(100% - .5cqw), calc(100% - .5cqw) 100%, 0 100%); }
    :host(.th-cyber) .lr.me { background: var(--acc); color: #0a0a12; }
    :host(.th-cyber) .lr.me * { color: #0a0a12 !important; text-shadow: none; }
    :host(.th-cyber) .key { border-radius: 0; background: rgba(10,10,18,.92); border-color: rgba(0,240,255,.55); clip-path: polygon(0 0, 100% 0, 100% calc(100% - .45cqw), calc(100% - .45cqw) 100%, 0 100%); }
    :host(.th-cyber) .key.down { background: var(--kc); border-color: var(--kc); box-shadow: none; }
    :host(.th-cyber) .key.down * { text-shadow: none; }
    :host(.th-cyber) .trail, :host(.th-cyber) .vtrail, :host(.th-cyber) .trail i, :host(.th-cyber) .vtrail i, :host(.th-cyber) .beats i { border-radius: 0; }
    :host(.th-cyber) .tag { border-radius: 0; background: var(--acc); color: #0a0a12; font-weight: 700; letter-spacing: .1cqw; clip-path: polygon(0 0, 100% 0, 100% 60%, calc(100% - .4cqw) 100%, 0 100%); }
    :host(.th-cyber) .tag.broke { background: #ff003c; color: #fff; }
    :host(.th-cyber) .mapc .cov::after { background: linear-gradient(90deg, rgba(10,10,18,.95), rgba(10,10,18,.3)); }
    /* 終端機: green phosphor text on black, scanlines, square frames */
    :host(.th-term) { color: #33ff66; }
    :host(.th-term) .card { background: repeating-linear-gradient(0deg, rgba(51,255,102,.05) 0 1px, transparent 1px 3px), rgba(0,10,2,.9); border: 1px solid rgba(51,255,102,.55); border-radius: 0;
        backdrop-filter: none; box-shadow: 0 0 .9cqw rgba(51,255,102,.18); }
    :host(.th-term) .card::after { border-radius: 0; }
    :host(.th-term) .card, :host(.th-term) .lr, :host(.th-term) .jr b, :host(.th-term) .cn, :host(.th-term) .key { color: #33ff66; text-shadow: 0 0 .35cqw rgba(51,255,102,.65); }
    :host(.th-term) .dim, :host(.th-term) .lbl, :host(.th-term) .lr .sc, :host(.th-term) .lr .pos, :host(.th-term) .key small { color: rgba(51,255,102,.6) !important; }
    :host(.th-term) .lbl { letter-spacing: .1cqw; font-size: .8cqw; }
    :host(.th-term) .lbl::before { content: "> "; }
    :host(.th-term) .jr { border-radius: 0; background: rgba(0,10,2,.88); border: 1px solid rgba(51,255,102,.3); border-left: .25cqw solid var(--c); }
    :host(.th-term) .jr span { font-size: .85cqw; }
    :host(.th-term) .lr { border-radius: 0; background: rgba(0,10,2,.85); border: 1px solid rgba(51,255,102,.2); font-size: .95cqw; }
    :host(.th-term) .lr.me { background: #33ff66; }
    :host(.th-term) .lr.me, :host(.th-term) .lr.me * { color: #001a06 !important; text-shadow: none; }
    :host(.th-term) .key { border-radius: 0; background: rgba(0,10,2,.9); border-color: rgba(51,255,102,.5); }
    :host(.th-term) .key.down { background: #33ff66; border-color: #33ff66; box-shadow: 0 0 .9cqw rgba(51,255,102,.7); }
    :host(.th-term) .key.down, :host(.th-term) .key.down * { color: #001a06 !important; text-shadow: none; }
    :host(.th-term) .trail, :host(.th-term) .vtrail, :host(.th-term) .trail i, :host(.th-term) .vtrail i, :host(.th-term) .beats i { border-radius: 0; }
    :host(.th-term) .tag { border-radius: 0; background: transparent; color: #33ff66; border: 1px solid #33ff66; font-size: .85cqw; text-shadow: 0 0 .35cqw rgba(51,255,102,.7); }
    :host(.th-term) .tag.broke { color: #ff5f56; border-color: #ff5f56; text-shadow: 0 0 .35cqw rgba(255,95,86,.7); }
    :host(.th-term) .mapc .cov::after { background: linear-gradient(90deg, rgba(0,10,2,.95), rgba(0,10,2,.45)); }
    /* 蒸氣波: an 80s sunset: pink-to-cyan, purple night, offset pink / cyan lettering */
    :host(.th-vapor) .card { background: linear-gradient(180deg, rgba(255,113,206,.28), rgba(1,205,254,.12)), rgba(26,11,46,.82); border: 1px solid rgba(255,113,206,.65); border-radius: .6cqw;
        backdrop-filter: blur(6px); box-shadow: 0 0 1.1cqw rgba(255,113,206,.3); }
    :host(.th-vapor) .card::after { border-radius: .6cqw; }
    :host(.th-vapor) .lbl { color: #01cdfe; letter-spacing: .18cqw; }
    :host(.th-vapor) .tn, :host(.th-vapor) .cn { text-shadow: .12cqw .12cqw 0 #ff71ce, -.07cqw -.07cqw 0 #01cdfe; }
    :host(.th-vapor) .lr .sc, :host(.th-vapor) .lr .pos, :host(.th-vapor) .key small, :host(.th-vapor) .mapc .tn, :host(.th-vapor) .mapc small, :host(.th-vapor) .dim .tn { text-shadow: none; }
    :host(.th-vapor) .jr { border-radius: .4cqw; background: rgba(26,11,46,.82); border-left: .28cqw solid var(--c); box-shadow: inset 0 -.12cqw 0 rgba(1,205,254,.35); }
    :host(.th-vapor) .lr { border-radius: .4cqw; background: rgba(26,11,46,.8); }
    :host(.th-vapor) .lr.me { background: linear-gradient(90deg, #ff71ce, #b967ff 50%, #01cdfe); }
    :host(.th-vapor) .lr.me * { text-shadow: none; }
    :host(.th-vapor) .key { border-radius: .4cqw; background: rgba(26,11,46,.85); border-color: rgba(1,205,254,.55); }
    :host(.th-vapor) .key.down { background: var(--kc); border-color: #fff; box-shadow: 0 0 1cqw #ff71ce; }
    :host(.th-vapor) .key.down * { text-shadow: none; }
    :host(.th-vapor) .tag { border-radius: .4cqw; background: linear-gradient(90deg, #ff71ce, #01cdfe); color: #1a0b2e; }
    :host(.th-vapor) .tag.broke { background: linear-gradient(90deg, #ff6b6b, #b967ff); color: #fff; }
    :host(.th-vapor) .mapc .cov::after { background: linear-gradient(90deg, rgba(26,11,46,.92), rgba(26,11,46,.2)); }

    /* 無框 (卡片底, a themed look's own starting point since 2026-12-27, owner: only the lettering and the theme's
       touches, no box round every part): the boxes go, a dark glow keeps the words readable on any background */
    :host(.nobox) .card, :host(.nobox) .jr, :host(.nobox) .lr, :host(.nobox) .lr.me, :host(.nobox) .tag, :host(.nobox) .tag.broke, :host(.nobox) .chip, :host(.nobox) .pill, :host(.nobox) .tuc, :host(.nobox) .tuc .bot, :host(.nobox) .tus, :host(.nobox) .klane .kl:not(.down) {
        background: none !important; border-color: transparent !important; box-shadow: none; backdrop-filter: none; clip-path: none; }
    :host(.nobox) .card::after, :host(.nobox) .jr::after, :host(.nobox) .mapc .cov::after { display: none; }
    :host(.nobox) .mapc .cov { background-image: none !important; }
    :host(.nobox) .trail, :host(.nobox) .vtrail { background: none; }
    :host(.nobox) .w { text-shadow: 0 0 .22cqw rgba(0,0,0,.95), 0 .08cqw .55cqw rgba(0,0,0,.75); }
    :host(.nobox) .lbl, :host(.nobox) .dim, :host(.nobox) .lr .pos, :host(.nobox) .lr .sc, :host(.nobox) .mapc .row, :host(.nobox) .mapc .time, :host(.nobox) .mapc .t span { color: rgba(255,255,255,.86); }
    :host(.nobox) .lr .sc, :host(.nobox) .lr .pos, :host(.nobox) .key small, :host(.nobox) .mapc .tn, :host(.nobox) .mapc small, :host(.nobox) .dim .tn, :host(.nobox) .lbl .tn, :host(.nobox) .lbl.tn, :host(.nobox) .tn.lbl, :host(.nobox) .tn.dim, :host(.nobox) .tkb .bp, :host(.nobox) .an, :host(.nobox) .jr span, :host(.nobox) .tag { text-shadow: 0 0 .22cqw rgba(0,0,0,.95), 0 .08cqw .55cqw rgba(0,0,0,.75) !important; }
    /* letters filled with a gradient: a shadow would show through them */
    :host(.nobox) .rank, :host(.nobox) .rk, :host(.nobox) .ttime, :host(.nobox) .fcbig, :host(.nobox) .mile { text-shadow: none; } :host(.nobox) .rank, :host(.nobox) .rk { filter: drop-shadow(0 0 .25cqw rgba(0,0,0,.7)); }
    :host(.nobox) .lr.me, :host(.nobox) .lr.me * { color: color-mix(in srgb, var(--acc) 55%, #fff) !important; text-shadow: 0 0 .22cqw rgba(0,0,0,.95), 0 .08cqw .55cqw rgba(0,0,0,.75) !important; }
    :host(.nobox) .lr.me .nm { font-weight: 800; }
    :host(.nobox) .tag { color: var(--acc); } :host(.nobox) .tag.broke { color: #fca5a5; }
    :host(.nobox) .key:not(.down) { background: transparent; color: #fff; box-shadow: none; }
    :host(.nobox) .key:not(.down) small { color: rgba(255,255,255,.86); }
    :host(.nobox) .key.down, :host(.nobox) .key.down * { text-shadow: none !important; }
    :host(.nobox.th-neon) .lbl, :host(.nobox.th-bold) .lbl, :host(.nobox.th-arcade) .lbl, :host(.nobox.th-cyber) .lbl { color: var(--acc); }
    :host(.nobox.th-wa) .lbl { color: #e3c27e; } :host(.nobox.th-vapor) .lbl { color: #01cdfe; }
    :host(.nobox.th-term) .lbl, :host(.nobox.th-term) .dim, :host(.nobox.th-term) .lr .sc, :host(.nobox.th-term) .lr .pos, :host(.nobox.th-term) .key small { color: #7dffa0 !important; }
    :host(.nobox.th-term) .key:not(.down) { color: #33ff66; } :host(.nobox.th-pop) .key:not(.down) { border-color: #fff; }
    :host(.nobox.th-neon) .tn, :host(.nobox.th-neon) .cn { text-shadow: 0 0 .22cqw rgba(0,0,0,.9), 0 0 .6cqw rgba(var(--acc-a),.95), 0 0 1.5cqw rgba(var(--acc-a),.5); }
    :host(.nobox.th-vapor) .tn, :host(.nobox.th-vapor) .cn { text-shadow: .12cqw .12cqw 0 #ff71ce, -.07cqw -.07cqw 0 #01cdfe, 0 0 .7cqw rgba(26,11,46,.95); }
    :host(.nobox.th-cyber) .tn, :host(.nobox.th-cyber) .cn { text-shadow: -.09cqw 0 rgba(0,240,255,.85), .09cqw 0 rgba(255,0,60,.85), 0 0 .6cqw rgba(0,0,0,.95); }
    :host(.nobox.th-term) .tn, :host(.nobox.th-term) .cn { color: #33ff66; text-shadow: 0 0 .22cqw rgba(0,0,0,.95), 0 0 .5cqw rgba(51,255,102,.75); }
    `;

    // the themed presets: 直播風's parts and places, in one designed look each (font, accent, theme)
    const THEME_FONTS = ['chakra', 'barlow', 'outfit', 'silkscreen', 'inter', 'bangers', 'mincho', 'rajdhani', 'vt323', 'righteous'];
    for (const [k, look] of [['霓虹', { theme: 'neon', font: 'chakra', accent: 'custom', custom: '#38e8ff', base: 'none' }],
        ['粗體轉播', { theme: 'bold', font: 'barlow', accent: 'custom', custom: '#ffd23f', base: 'none' }],
        ['柔光', { theme: 'soft', font: 'outfit', accent: 'custom', custom: '#c4b5fd', base: 'none' }],
        ['復古街機', { theme: 'arcade', font: 'silkscreen', accent: 'custom', custom: '#7cff6b', base: 'none' }],
        ['極簡線條', { theme: 'line', font: 'inter', accent: 'custom', custom: '#e5e7eb', base: 'none' }],
        ['漫畫普普', { theme: 'pop', font: 'bangers', accent: 'custom', custom: '#ff4d6d', base: 'none' }],
        ['和風', { theme: 'wa', font: 'mincho', accent: 'custom', custom: '#d94a38', base: 'none' }],
        ['賽博龐克', { theme: 'cyber', font: 'rajdhani', accent: 'custom', custom: '#fcee0a', base: 'none' }],
        ['終端機', { theme: 'term', font: 'vt323', accent: 'custom', custom: '#33ff66', base: 'none' }],
        ['蒸氣波', { theme: 'vapor', font: 'righteous', accent: 'custom', custom: '#ff71ce', base: 'none' }]]) PRESETS[k] = { on: { ...PRESETS['直播風'].on }, pos: PRESETS['直播風'].pos, look };

    // ---------- mount ----------
    sh.innerHTML = `<style>${css}</style><div id="catch"></div><div id="parts"></div>`;
    const partsEl = sh.getElementById('parts');
    let mounted = [];
    const SIDE = /^(player|pp|lb|diff|acccurve|map|acc|judg|keys|tbpm|mods|text)$/;
    const inMode = (p) => !p.modes || p.modes.includes(MODE);
    const partOf = (id) => PARTS.find((p) => p.id === id) || { name: id, styles: [] };
    const styleName = (it) => ((partOf(it.id).styles.find((s) => s[0] === it.style) || [])[1]) || it.style;
    const itemOf = (uid) => state.items.find((i) => i.uid === uid);
    const mOf = (uid) => mounted.find((m) => m.it.uid === uid);
    /* Watching (not editing) in a stage wider or taller than 16:9: the parts near the box's left / right
       (top / bottom) side move out by the room left over, so they keep the same distance to the screen's
       edge as in the editor, instead of floating at the 16:9 box's edge. The play field sits in the middle
       sized by the box, so this only moves them further from it. Parts in the middle third stay. */
    function updateEdges() {
        const w = stage.clientWidth, h = stage.clientHeight, bw = parseFloat(root.style.width) || w, bh = parseFloat(root.style.height) || h;
        const ex = editing || VIDEO ? 0 : Math.max(0, (w - bw) / 2), ey = editing || VIDEO ? 0 : Math.max(0, (h - bh) / 2);
        root.style.setProperty('--ex', '0px'); root.style.setProperty('--ey', '0px');
        if (ex < 1 && ey < 1) return;
        const box = partsEl.getBoundingClientRect(); if (!box.width) return;
        for (const m of mounted) {
            const r = m.el.getBoundingClientRect();
            const cx = ((r.left + r.right) / 2 - box.left) / box.width, cy = ((r.top + r.bottom) / 2 - box.top) / box.height;
            m.el.style.setProperty('--hx', cx < .4 ? -1 : cx > .6 ? 1 : 0);
            m.el.style.setProperty('--hy', cy < .4 ? -1 : cy > .6 ? 1 : 0);
        }
        root.style.setProperty('--ex', ex + 'px'); root.style.setProperty('--ey', ey + 'px');
    }
    function applyItem(m) {
        if (!m) return;
        const it = m.it, el = m.el;
        el.style.left = it.x + '%'; el.style.top = it.y + '%';
        el.style.transformOrigin = `${it.ax * 100}% ${it.ay * 100}%`;
        el.style.transform = `translate(calc(var(--hx, 0) * var(--ex, 0px)), calc(var(--hy, 0) * var(--ey, 0px))) translate(${-it.ax * 100}%, ${-it.ay * 100}%) rotate(${it.rot}deg) scale(${it.scale * (it.sx ?? 1) * (it.fx ? -1 : 1)}, ${it.scale * (it.sy ?? 1) * (it.fy ? -1 : 1)})`;
        el.style.setProperty('--op', it.op);
        el.style.zIndex = it.z;
        if (it.cc) el.style.setProperty('--cc', it.cc); else el.style.removeProperty('--cc');
        el.style.visibility = it.hide ? 'hidden' : '';
    }
    function mount() {
        partsEl.innerHTML = ''; mounted = [];
        for (const it of [...state.items].sort((a, b) => a.z - b.z)) {
            if (!B[it.id] || !PARTS.some((p) => p.id === it.id) || !inMode(partOf(it.id))) continue;
            if (!partOf(it.id).styles.some((x) => x[0] === it.style)) it.style = partOf(it.id).styles[0][0];
            const el = document.createElement('div'); el.className = 'w' + (SIDE.test(it.id) ? ' side' : ''); el.dataset.uid = it.uid;
            partsEl.appendChild(el);
            const m = { id: it.id, it, el, up: () => {} };
            if (KEYS_K && it.id === 'keys') { kcOpen(it); fitKey = ''; }
            try { m.up = B[it.id](el, it.style, it) || (() => {}); } catch (err) { console.warn('hud-demo part', it.id, err); }
            applyItem(m); mounted.push(m);
        }
        lastW = 0;
    }
    // taiko: the parts a preset moved below the drum lane (TAIKO_BELOW) are measured and spread so they
    // don't cover each other: pushed down past what they touch, or made smaller when the screen runs out
    // osu! and osu!catch: the play field (as player.js fieldBounds draws its border) in this box's pixels
    function fieldRect(W, H) {
        // osu!mania: the stage, top to bottom (mania.js keeps prep.stageBox up to date)
        if (MODE === 3) {
            const sb = prep.stageBox || { l: .32, r: .68 }, cv = document.getElementById('rp-canvas'), box = partsEl.getBoundingClientRect();
            const c = cv && !VIDEO ? cv.getBoundingClientRect() : { left: box.left, width: W }; // a video's own picture is the box
            return { x0: c.left - box.left + sb.l * c.width, x1: c.left - box.left + sb.r * c.width, y0: 0, y1: H };
        }
        const k = Math.min(H / 480, (W * (MODE === 2 ? .96 : .92)) / (MODE === 2 ? 592 : 512));
        const ox = (W - 512 * k) / 2;
        if (MODE === 2) return { x0: ox - 24 * k, x1: ox + 536 * k, y0: 0, y1: H };
        const R = (prep.radius || 32) * k, oy = (H - 384 * k) / 2 + 8 * k;
        return { x0: ox - R, x1: ox + 512 * k + R, y0: Math.max(0, oy - R), y1: Math.min(H, oy + 384 * k + R) };
    }
    /* osu!mania: the 按鍵 part beside the stage, whatever the number of keys. Reaching into the stage it moves out to the
       box's edge, then gets smaller until it fits; one stacked past the bottom gets smaller too. Not when the visitor
       placed it by hand at this key count, nor when it was put on the stage on purpose (its middle in the stage's). */
    let fitKey = '';
    function fitKeys() {
        if (!KEYS_K || drag || !prep.stageBox) return;
        const W = partsEl.clientWidth, H = partsEl.clientHeight, box = partsEl.getBoundingClientRect(); if (!W || !box.width) return;
        const ms = mounted.filter((m) => m.id === 'keys' && !m.it.hide && !m.it.rot && m.el.offsetWidth);
        const key = [W, H, prep.stageBox.l.toFixed(3), prep.stageBox.r.toFixed(3), ...ms.map((m) => `${m.el.offsetWidth}x${m.el.offsetHeight}`)].join();
        if (key === fitKey) return; fitKey = key;
        const z = W / box.width, f = fieldRect(box.width, box.height), x0 = f.x0 * z, x1 = f.x1 * z, g = H * .012;
        let done = false;
        for (const m of ms) {
            const it = m.it, c = it.kc; if (!c || c.u[KEYS_K]) continue;
            const w0 = m.el.offsetWidth * (it.sx ?? 1), h0 = m.el.offsetHeight * (it.sy ?? 1);
            let w = w0 * it.scale, l = (it.x / 100) * W - it.ax * w; const mid = l + w / 2, right = mid > (x0 + x1) / 2;
            if (Math.abs(mid - (x0 + x1) / 2) > (x1 - x0) * .25 && l < x1 + g && l + w > x0 - g) {
                const a = right ? x1 + g : g, b = right ? W - g : x0 - g; // the room on its side
                if (b - a > W * .04) {
                    // its outer edge stays, or moves out as far as needed
                    let out = right ? l + w : l;
                    if (right) out = Math.min(Math.max(out, a + w), Math.max(b, out)); else out = Math.max(Math.min(out, b - w), Math.min(a, out));
                    it.scale = Math.max(.25, Math.min(it.scale, (right ? out - a : b - out) / w0)); w = w0 * it.scale;
                    l = right ? out - w : out; it.x = ((l + it.ax * w) / W) * 100;
                }
            }
            const top = (it.y / 100) * H - it.ay * h0 * it.scale;
            if (it.ay === 0 && top < H * .9 && top + h0 * it.scale > H) { const k = Math.max(.25, (H - top) / h0), w1 = w0 * it.scale; if (k < it.scale) { if (it.ax === .5) it.x += ((right ? 1 : -1) * (w1 - w0 * k) / 2 / W) * 100; it.scale = k; } }
            c.v = kcNow(it); applyItem(m); done = true;
        }
        if (done && editing) syncRight();
    }
    // a preset in osu! / osu!catch: nothing on the play field. A part that reaches into it goes to the nearer
    // side (left or right of the field), made small enough to fit there; each side is then stacked top to
    // bottom without overlaps, and made smaller together if it runs past the bottom. (Parts that only flash
    // up over the play — judgement pops, early / late, combo milestones, the break countdown — stay.)
    const OVER_PLAY = MODE === 3 ? /^(pop|el|mile|brk|he)$/ : /^(pop|el|mile|brk)$/; // mania: the hit error bar sits on the stage, as in stable
    function settleField() {
        if (MODE === 1) return;
        const box = partsEl.getBoundingClientRect(); if (!box.height) return;
        const W = box.width, H = box.height, g = H * .012;
        const f = fieldRect(W, H);
        const rel = (m) => { const r = m.el.getBoundingClientRect(); return { l: r.left - box.left, r: r.right - box.left, t: r.top - box.top, b: r.bottom - box.top, w: r.width, h: r.height }; };
        const moveBy = (m, dx, dy) => { m.it.x += (dx / W) * 100; m.it.y += (dy / H) * 100; applyItem(m); };
        const sides = { L: [], R: [] };
        for (const m of mounted) {
            if (m.it.hide || OVER_PLAY.test(m.id)) continue;
            let r = rel(m); if (!r.w || !r.h) continue;
            const side = (r.l + r.r) / 2 < W / 2 ? 'L' : 'R';
            const colL = side === 'L' ? g : f.x1 + g, colR = side === 'L' ? f.x0 - g : W - g, colW = colR - colL;
            const inField = r.r > f.x0 + 1 && r.l < f.x1 - 1 && r.b > f.y0 + 1 && r.t < f.y1 - 1;
            if (inField) {
                if (r.w > colW) { m.it.scale = Math.max(.3, m.it.scale * (colW / r.w)); applyItem(m); r = rel(m); }
                moveBy(m, side === 'L' ? colL - r.l : colR - r.r, 0);
            }
            sides[side].push(m);
        }
        for (const list of Object.values(sides)) {
            for (let pass = 0; pass < 4; pass++) {
                list.sort((a, b) => rel(a).t - rel(b).t);
                let bottom = -1e9;
                for (const m of list) {
                    const r = rel(m);
                    if (r.r < -box.left || r.l > innerWidth - box.left) continue; // off screen
                    // only parts in the same column push each other (a wide top bar is not in a column)
                    if (r.t < bottom + g) moveBy(m, 0, bottom + g - r.t);
                    if (r.t < g) moveBy(m, 0, g - r.t);
                    bottom = Math.max(bottom, rel(m).b);
                }
                if (bottom <= H - g) break;
                // past the bottom: all of this side a little smaller, from the top again
                const used = bottom - Math.min(...list.map((m) => rel(m).t)), room = H - 2 * g;
                const k = Math.max(.6, room / used);
                for (const m of list) { m.it.scale *= k; applyItem(m); const r = rel(m); moveBy(m, 0, g + (r.t - g) * k - r.t); }
            }
        }
    }
    // after the parts have drawn their numbers once (a new preset's sizes are only right then)
    function settleSoon() {
        const go = () => { if (stopped) return; settleTaiko(); settleField(); settleField(); for (const m of mounted) if (m.it.kc) { const c = m.it.kc; c.b = [c.b[0], m.it.x, m.it.y]; c.a = [KEYS_K, ...kcNow(m.it)]; c.u = {}; c.v = kcNow(m.it); fitKey = ''; } save(); if (editing) drawAll(); };
        // and again once a style's web fonts have come in (the parts grow or shrink with them)
        requestAnimationFrame(() => requestAnimationFrame(() => { go(); const fam = root.style.getPropertyValue('--font'); if (document.fonts && fam) Promise.all(['400', '700', 'italic 800'].map((w) => document.fonts.load(`${w} 20px ${fam}`, '0123456789'))).then(() => requestAnimationFrame(go), () => {}); }));
    }
    function settleTaiko() {
        if (MODE !== 1) return;
        const st = partsEl.getBoundingClientRect(); if (!st.height) return;
        const gap = st.height * .008, laneBottom = st.top + st.height * .52;
        // the mascot above the drum (taiko.js keeps prep.mascotBox, shares of the canvas): parts on it move to its right.
        // It sits at the screen's left edge and scales with the screen's height, as the parts' box (16:9) does, so its
        // right edge is the same share of the box on any wide screen, the editor's smaller view included.
        // (stable's own HP bar runs over it, as in the game.)
        const mb = prep.mascotBox, cvs = document.getElementById('rp-canvas');
        if (mb && cvs && cvs.clientHeight) {
            const xr = ((mb.r * cvs.clientWidth) / cvs.clientHeight) * (9 / 16) * 100 + 1, yb = mb.b * 100, yt = Math.max(0, mb.t * 100);
            for (const m of mounted) {
                if (m.it.hide || OVER_PLAY.test(m.id) || (m.id === 'hp' && m.it.style === 'skin')) continue;
                const r = m.el.getBoundingClientRect(); if (!r.width || !r.height) continue;
                const w = (r.width / st.width) * 100, h = (r.height / st.height) * 100, l = m.it.x - m.it.ax * w, t = m.it.y - m.it.ay * h;
                if (!(l < xr && l + w / 2 < 40 && t < yb && t + h > yt)) continue;
                m.it.x += xr - l; applyItem(m);
                // now running into a part on its right (資訊模式's map card and the HP line): smaller, to end before it
                const n = m.el.getBoundingClientRect();
                for (const o of mounted) {
                    if (o === m || o.it.hide || OVER_PLAY.test(o.id)) continue;
                    const q = o.el.getBoundingClientRect();
                    if (q.width && q.left > n.left + 4 && Math.min(q.right, n.right) - Math.max(q.left, n.left) > 3 && Math.min(q.bottom, n.bottom) - Math.max(q.top, n.top) > 3) {
                        m.it.scale = Math.max(.55, m.it.scale * ((q.left - gap - n.left) / n.width)); applyItem(m); break;
                    }
                }
            }
        }
        const vis = mounted.filter((m) => !m.it.hide);
        const isMov = (m) => m.it.ay === 0 && m.el.getBoundingClientRect().top >= laneBottom - 2;
        const placed = vis.filter((m) => !isMov(m)).map((m) => m.el.getBoundingClientRect());
        const hitOf = (r) => placed.find((p) => Math.min(p.right, r.right) - Math.max(p.left, r.left) > 4 && Math.min(p.bottom, r.bottom) - Math.max(p.top, r.top) > 4);
        for (const m of vis.filter(isMov).sort((a, b) => a.el.getBoundingClientRect().top - b.el.getBoundingClientRect().top)) {
            let r = m.el.getBoundingClientRect();
            for (let n = 0; n < 8; n++) {
                const hit = hitOf(r); if (!hit) break;
                if (hit.top > r.top + 4) { // something below it: smaller, to end above it
                    const k = (hit.top - gap - r.top) / r.height;
                    if (k < .55) { m.it.y += ((hit.bottom + gap - r.top) / st.height) * 100; applyItem(m); r = m.el.getBoundingClientRect(); if (r.bottom > st.bottom) { m.it.y -= ((hit.bottom + gap - hit.top) / st.height) * 100; m.it.scale = Math.max(.55, m.it.scale * k); applyItem(m); break; } continue; }
                    m.it.scale *= k; applyItem(m); r = m.el.getBoundingClientRect(); continue;
                }
                m.it.y += ((hit.bottom + gap - r.top) / st.height) * 100; applyItem(m); r = m.el.getBoundingClientRect();
                if (r.bottom > st.bottom - gap) { const k = (st.bottom - gap - r.top) / r.height; m.it.scale = Math.max(.55, m.it.scale * k); applyItem(m); r = m.el.getBoundingClientRect(); }
            }
            placed.push(r);
        }
    }
    function applyGlobals() {
        const a = state.accent === 'site' ? siteAccent() : state.accent === 'custom' ? (hex2rgb(state.custom) || fromBg) : fromBg;
        root.style.setProperty('--acc', `rgb(${a.join(',')})`); root.style.setProperty('--acc-a', a.join(','));
        root.style.setProperty('--pw', { off: 0, weak: .5, normal: 1, strong: 1.8, kiai: 1 }[state.pulse] ?? 1);
        root.style.setProperty('--roll', state.numbers === 'jump' ? '0s' : '.5s');
        const base = { glass: ['linear-gradient(160deg, rgba(28,30,46,.74), rgba(12,13,22,.6))', '1px solid rgba(255,255,255,.1)', 'blur(10px)', '0 .4cqw 1.6cqw rgba(0,0,0,.35)'],
            solid: ['#15161f', '1px solid #2c3048', 'none', '0 .3cqw 1cqw rgba(0,0,0,.4)'], none: ['transparent', '1px solid transparent', 'none', 'none'],
            map: [`linear-gradient(160deg, rgba(10,11,18,.5), rgba(10,11,18,.78)), ${BGB} center/cover`, '1px solid rgba(255,255,255,.14)', 'none', '0 .4cqw 1.6cqw rgba(0,0,0,.45)'] }[state.base] || [];
        for (const t of THEMES) root.classList.toggle('th-' + t, state.theme === t);
        root.classList.toggle('nobox', state.base === 'none' && THEMES.includes(state.theme));
        root.style.setProperty('--cardbg', base[0]); root.style.setProperty('--cardline', base[1]); root.style.setProperty('--blur', base[2]); root.style.setProperty('--cardshadow', base[3]);
        root.style.setProperty('--font', { sans: '"Segoe UI", system-ui, sans-serif', mono: '"Cascadia Mono", Consolas, monospace', serif: 'Georgia, "Times New Roman", serif', round: '"Trebuchet MS", "Arial Rounded MT Bold", sans-serif', rubik: 'Rubik, "Segoe UI", sans-serif', comfortaa: 'Comfortaa, "Segoe UI", sans-serif', quicksand: 'Quicksand, "Segoe UI", sans-serif', robotomono: '"Roboto Mono", Consolas, monospace', chakra: '"Chakra Petch", "Segoe UI", sans-serif', barlow: '"Barlow Condensed", "Segoe UI", sans-serif', outfit: 'Outfit, "Segoe UI", sans-serif', silkscreen: 'Silkscreen, "Segoe UI", sans-serif', inter: 'Inter, "Segoe UI", sans-serif', bangers: 'Bangers, "Segoe UI", sans-serif', mincho: '"Zen Old Mincho", "Yu Mincho", serif', rajdhani: 'Rajdhani, "Segoe UI", sans-serif', vt323: 'VT323, Consolas, monospace', righteous: 'Righteous, "Segoe UI", sans-serif' }[state.font]);
    }

    const VARS = ['--acc', '--acc-a', '--pw', '--roll', '--cardbg', '--cardline', '--blur', '--cardshadow', '--font'];
    // ---------- the editor: panels on both sides, the play area shrunk between them ----------
    const UIK = 'hd-editor-ui-v1';
    let ui; try { ui = JSON.parse(localStorage.getItem(UIK)); } catch { ui = null; }
    ui = { grid: 0, snap: true, ...(ui || {}) };
    const saveUi = () => { try { localStorage.setItem(UIK, JSON.stringify(ui)); } catch {} };
    const redo = [];
    const pushUndo = () => { snap(); redo.length = 0; };
    const ED = { l: 292, r: 300, t: 58, b: 10 };
    let editing = false, sel = null, drag = null, inputUndo = false, delArm = 0;

    const edHost = document.createElement('div'); edHost.id = 'hd-ed';
    edHost.style.cssText = 'position:fixed;inset:0;z-index:2147483000;pointer-events:none';
    if (!VIDEO) document.body.appendChild(edHost);
    const es = edHost.attachShadow({ mode: 'open' });
    es.innerHTML = `<style>${css}</style><style>
    :host { font: 13px "Segoe UI", system-ui, "Microsoft JhengHei", sans-serif; color: #e8e9f2; }
    * { box-sizing: border-box; }
    .pn { position: fixed; pointer-events: auto; background: rgba(16,17,27,.97); border: 1px solid #2f3350; border-radius: 12px; box-shadow: 0 10px 40px rgba(0,0,0,.45); }
    #bar { left: 8px; right: 8px; top: 8px; height: 42px; display: flex; align-items: center; gap: 8px; padding: 0 10px; }
    #left { left: 8px; top: ${ED.t}px; bottom: ${ED.b}px; width: ${ED.l - 16}px; overflow: auto; padding: 4px 12px 12px; }
    #right { right: 8px; top: ${ED.t}px; bottom: ${ED.b}px; width: ${ED.r - 16}px; overflow: auto; padding: 4px 12px 12px; }
    :host(:not(.on)) .pn { display: none !important; }
    #fab { position: fixed; top: 0; left: 0; pointer-events: auto; font-size: 15px; padding: 9px 18px; border-radius: 999px; font-weight: 800; letter-spacing: .02em;
        background: linear-gradient(180deg, #f472b6, #db2777); color: #fff; border: 1px solid rgba(255,255,255,.35); box-shadow: 0 4px 18px rgba(0,0,0,.5);
        text-shadow: 0 1px 2px rgba(80,0,40,.45); white-space: nowrap; transition: opacity .35s, transform .15s; }
    #fab:hover { transform: scale(1.05); }
    #fab.idle { opacity: 0; pointer-events: none; }
    /* the first time: a pink ring pulses out a few times so it is seen */
    #fab.hello { animation: fabHello 1.4s ease-out 3; }
    @keyframes fabHello { 0% { box-shadow: 0 4px 18px rgba(0,0,0,.5), 0 0 0 0 rgba(244,114,182,.8); } 100% { box-shadow: 0 4px 18px rgba(0,0,0,.5), 0 0 0 18px rgba(244,114,182,0); } }
    :host(.on) #fab { display: none; }
    /* phones: editing needs a computer, the button only says so */
    #toast { position: fixed; right: 12px; top: 64px; max-width: min(320px, calc(100vw - 24px)); padding: 10px 14px; border-radius: 10px; background: rgba(16,17,27,.97); border: 1px solid #f472b6; color: #fff; font-size: 13px; line-height: 1.45; pointer-events: auto; box-shadow: 0 8px 28px rgba(0,0,0,.5); }
    @media (orientation: portrait) and (max-width: 760px) { :host { display: none; } }
    button { background: #20233a; color: #e8e9f2; border: 1px solid #3a3e55; border-radius: 6px; padding: 4px 9px; font: inherit; font-size: 12.5px; cursor: pointer; white-space: nowrap; }
    button:hover { border-color: #f472b6; }
    button.on { background: #f472b6; border-color: #f472b6; color: #1a1020; font-weight: 700; }
    button:disabled { opacity: .35; cursor: default; border-color: #3a3e55; }
    button.big { font-size: 14px; padding: 8px 14px; font-weight: 700; background: #f472b6; color: #1a1020; border-color: #f472b6; box-shadow: 0 4px 18px rgba(0,0,0,.5); }
    button.warn { border-color: #f87171; color: #fca5a5; }
    select, input[type=text], input[type=number] { background: #20233a; color: #e8e9f2; border: 1px solid #3a3e55; border-radius: 6px; padding: 3px 6px; font: inherit; font-size: 12.5px; min-width: 0; }
    input[type=number] { width: 64px; }
    input[type=range] { width: 100%; accent-color: #f472b6; }
    h4 { margin: 12px 0 6px; font-size: 12px; color: #9aa0b8; font-weight: 600; display: flex; align-items: center; gap: 6px; }
    h3 { margin: 10px 0 4px; font-size: 15px; }
    .row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; margin-bottom: 6px; }
    .row > span:first-child { color: #9aa0b8; min-width: 52px; }
    .grow { flex: 1; }
    .adds { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; }
    .adds button { text-align: left; overflow: hidden; text-overflow: ellipsis; }
    .ly { display: flex; align-items: center; gap: 6px; padding: 4px 6px; border-radius: 6px; cursor: pointer; }
    .ly:hover { background: #20233a; }
    .ly.sel { background: rgba(244,114,182,.22); }
    .ly .n { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .ly small { color: #8a90a8; }
    .ly button { padding: 1px 5px; }
    .ly.hid .n { opacity: .4; text-decoration: line-through; }
    .note { color: #8a90a8; font-size: 12px; line-height: 1.55; }
    .note kbd { background: #20233a; border: 1px solid #3a3e55; border-radius: 4px; padding: 0 4px; font: inherit; font-size: 11px; }
    .anc { display: grid; grid-template-columns: repeat(3, 26px); gap: 3px; }
    .anc button { width: 26px; height: 22px; padding: 0; }
    .sep { width: 1px; height: 24px; background: #2f3350; }
    #time { flex: 1; min-width: 80px; }
    #selbox { position: fixed; border: 1.5px solid #f472b6; box-shadow: 0 0 0 1px rgba(0,0,0,.5); pointer-events: none; }
    #selbox .tg { position: absolute; left: -1px; top: -21px; background: #f472b6; color: #1a1020; font-weight: 700; font-size: 11.5px; padding: 1px 6px; border-radius: 4px 4px 0 0; white-space: nowrap; }
    .hd { position: fixed; width: 12px; height: 12px; margin: -6px 0 0 -6px; background: #fff; border: 2px solid #f472b6; border-radius: 3px; pointer-events: auto; }
    .hd.nw, .hd.se { cursor: nwse-resize; } .hd.ne, .hd.sw { cursor: nesw-resize; }
    .hd.n, .hd.s, .hd.e, .hd.w { width: 10px; height: 10px; margin: -5px 0 0 -5px; border-radius: 50%; background: #f472b6; border-color: #fff; } .hd.n, .hd.s { cursor: ns-resize; } .hd.e, .hd.w { cursor: ew-resize; }
    .hd.rot { border-radius: 50%; cursor: grab; width: 14px; height: 14px; margin: -7px 0 0 -7px; }
    #rline { position: fixed; width: 1.5px; background: #f472b6; pointer-events: none; transform-origin: top; }
    #qbar { position: fixed; display: flex; gap: 3px; transform: translate(-100%, 0); pointer-events: auto; }
    #qbar button { width: 24px; height: 22px; padding: 0; border-radius: 5px; background: #f472b6; color: #1a1020; border: 0; font-weight: 800; font-size: 13px; line-height: 22px; cursor: pointer; }
    #qbar button:hover { background: #fbcfe8; }
    #cmenu { position: fixed; z-index: 20; min-width: 200px; max-width: 320px; padding: 5px; background: #1b1d2c; border: 1px solid #3a3e55; border-radius: 8px; box-shadow: 0 8px 28px rgba(0,0,0,.55); pointer-events: auto; font-size: 13px; }
    #cmenu .mi { display: flex; align-items: center; gap: 10px; width: 100%; padding: 6px 10px; border: 0; border-radius: 5px; background: none; color: #e8e9f2; text-align: left; cursor: pointer; font: inherit; }
    #cmenu .mi:hover, #cmenu .mi.open { background: #2a2d44; }
    #cmenu .mi span { flex: 1; } #cmenu .mi kbd { color: #8b90ad; font-size: 11px; font-family: inherit; white-space: nowrap; }
    #cmenu .mi.warn { color: #fca5a5; } #cmenu hr { border: 0; border-top: 1px solid #2c2f45; margin: 4px 2px; }
    #cmenu .sub { display: none; grid-template-columns: repeat(3, 30px); gap: 3px; padding: 4px 10px 6px; }
    #cmenu .sub.on { display: grid; }
    #cmenu .sub button { height: 26px; border-radius: 5px; border: 1px solid #3a3e55; background: #20233a; color: #e8e9f2; cursor: pointer; }
    #cmenu .sub button.on { background: #f472b6; color: #1a1020; border-color: #f472b6; }
    #adot { position: fixed; width: 10px; height: 10px; margin: -5px 0 0 -5px; border-radius: 50%; background: #fde68a; border: 2px solid #1a1020; pointer-events: none; }
    .g { position: fixed; background: #22d3ee; pointer-events: none; box-shadow: 0 0 6px #22d3ee; }
    [hidden] { display: none !important; }
    .adds { display: grid; grid-template-columns: 1fr 1fr; gap: 5px; }
    .addc { display: grid; gap: 3px; padding: 4px; border-radius: 8px; border: 1px solid #3a3e55; background: #181a28; cursor: pointer; min-width: 0; }
    .addc:hover { border-color: #f472b6; } .addc.on { border-color: #f472b6; box-shadow: 0 0 0 1px #f472b6; background: #2a1d2c; }
    .addc > span { font-size: 11.5px; line-height: 1.25; color: #d6d8e6; overflow-wrap: anywhere; hyphens: auto; } /* long languages take two lines */
    #left { padding: 0; display: flex; flex-direction: column; overflow: hidden; }
    .tabs { display: grid; grid-template-columns: 1.15fr 1fr .8fr; gap: 3px; padding: 8px 8px 0; border-bottom: 1px solid #2f3350; flex: none; }
    .tabs button { border-radius: 8px 8px 0 0; border-bottom: 0; padding: 7px 4px; background: transparent; border-color: transparent; color: #9aa0b8; font-size: 12.5px; }
    .tabs button.on { background: #20233a; border-color: #3a3e55; color: #fff; font-weight: 700; box-shadow: inset 0 2px 0 #f472b6; }
    .tabs small { background: #2f3350; border-radius: 8px; padding: 0 5px; font-size: 10.5px; }
    .tbody { flex: 1; overflow: auto; padding: 0 12px 12px; }
    .sticky { position: sticky; top: 0; z-index: 2; background: rgba(16,17,27,.98); padding: 8px 0 6px; margin: 0 -2px; border-bottom: 1px solid #23263a; }
    .sticky input { width: 100%; padding: 6px 9px; border-radius: 8px; }
    .chips { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 6px; }
    .chips button { border-radius: 14px; padding: 2px 9px; font-size: 11.5px; }
    h4 small { margin-left: auto; color: #6b7090; font-weight: 400; }
    .addc .meta { display: flex; justify-content: space-between; align-items: center; min-height: 14px; }
    .addc .meta small { color: #7d83a0; font-size: 10.5px; }
    .addc .meta em { font-style: normal; font-size: 10.5px; color: #1a1020; background: #86efac; border-radius: 6px; padding: 0 5px; }
    .pres { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 4px; }
    .kv2 { display: grid; grid-template-columns: 62px 1fr; gap: 7px 6px; align-items: center; }
    .kv2 > span { color: #9aa0b8; }
    .kv2 .row { margin: 0; gap: 3px; }
    .kv2 .row button { padding: 3px 7px; }
    #right h3 { margin: 0; flex: 1; font-size: 15px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .rh { display: flex; align-items: center; gap: 4px; position: sticky; top: -4px; z-index: 2; background: rgba(16,17,27,.98); padding: 10px 0 8px; margin-bottom: 2px; border-bottom: 1px solid #23263a; }
    details { border-bottom: 1px solid #23263a; }
    summary { cursor: pointer; list-style: none; padding: 9px 2px; font-size: 12.5px; font-weight: 600; color: #c9cce0; display: flex; align-items: center; gap: 6px; }
    summary::-webkit-details-marker { display: none; }
    summary::before { content: "▸"; color: #6b7090; transition: transform .15s; }
    details[open] > summary::before { transform: rotate(90deg); }
    summary small { color: #f9a8d4; font-weight: 400; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .sb { padding: 0 0 10px; }
    .pos2 { display: grid; grid-template-columns: 1fr auto; gap: 10px; align-items: start; }
    .kv { display: grid; grid-template-columns: 14px 1fr 12px; gap: 4px 5px; align-items: center; }
    .kv > span, .sl > span { color: #9aa0b8; }
    .kv i, .sl i { font-style: normal; color: #6b7090; font-size: 11px; }
    .mini-l { color: #9aa0b8; font-size: 11px; margin-bottom: 3px; text-align: center; }
    .sl { display: grid; grid-template-columns: minmax(30px, max-content) minmax(70px, 1fr) 54px 12px; gap: 5px 6px; align-items: center; margin: 8px 0 6px; }
    .sl b { font-weight: 400; text-align: right; }
    .opts { border-top: 1px solid #23263a; margin-top: 10px; }
    .op { display: grid; grid-template-columns: 62px 1fr auto; gap: 6px; align-items: center; margin: 6px 0; }
    .op > span { color: #9aa0b8; } .op small { color: #6b7090; font-size: 11px; } .op b { font-weight: 400; min-width: 28px; text-align: right; }
    label.op { grid-template-columns: auto 1fr; cursor: pointer; } label.op span { color: #e8e9f2; }
    .op input[type=color] { width: 100%; height: 26px; padding: 0 2px; background: #20233a; border: 1px solid #3a3e55; border-radius: 6px; }
    .varsw { display: flex; align-items: center; gap: 3px; color: #fde68a; white-space: nowrap; }
    .varsw button { padding: 3px 9px; }
    .varsw button.on { background: #fde68a; border-color: #fde68a; }
    .dh { display: flex; align-items: center; gap: 6px; padding: 10px 0 6px; }
    .dh b { flex: 1; font-size: 14px; }
    .dh button { padding: 1px 7px; }
    /* B: one long list like lazer */
    :host(.vB) #left { padding: 0; }
    .long .adds { grid-template-columns: 1fr; gap: 6px; }
    .long .thc { height: 78px; }
    .long h4 { position: sticky; top: 44px; z-index: 1; background: rgba(16,17,27,.98); margin: 0; padding: 10px 0 6px; font-size: 12.5px; color: #e8e9f2; }
    .long .addc { grid-template-columns: 1fr; }
    #pop { position: fixed; left: ${16 + 302}px; top: 58px; width: 300px; max-height: calc(100vh - 80px); overflow: auto; padding: 0 12px 12px; z-index: 5; border-color: #f472b6; }
    .flat { padding-bottom: 6px; border-bottom: 1px solid #23263a; }
    .flat > h4 { margin: 12px 0 6px; color: #e8e9f2; font-size: 12.5px; }
    .flat > h4 small { margin-left: 4px; color: #f9a8d4; font-weight: 400; }
    /* C: icon rail + drawer */
    :host(.vC) #left { flex-direction: row; }
    .rail { width: 76px; flex: none; display: flex; flex-direction: column; gap: 4px; padding: 8px 0; align-items: center; border-right: 1px solid #23263a; overflow-y: auto; }
    .rail button { width: 68px; padding: 7px 0 5px; display: grid; justify-items: center; gap: 3px; background: transparent; border-color: transparent; border-radius: 10px; }
    .rail button:hover { background: #20233a; }
    .rail button b { font-size: 24px; line-height: 1.1; font-weight: 400; }
    .rail button span { font-size: 13px; color: #c3c7da; font-weight: 600; white-space: normal; line-height: 1.15; text-align: center; }
    .rail button.on { background: rgba(244,114,182,.2); border-color: #f472b6; }
    .rail button.on span { color: #fff; }
    .rsep { width: 40px; height: 1px; background: #2f3350; margin: 4px 0; }
    .drawer { flex: 1; min-width: 0; display: flex; flex-direction: column; }
    .drawer .dh { padding: 10px 12px 6px; border-bottom: 1px solid #23263a; }
    .drawer .tbody { padding: 0 10px 12px; }
    .drawer #plist .adds { grid-template-columns: 1fr 1fr; margin-top: 8px; }
    #cat { position: fixed; inset: 0; z-index: 10; pointer-events: auto; background: rgba(10,11,18,.97); display: flex; flex-direction: column; }
    #cat[hidden] { display: none !important; }
    #cat .ch { display: flex; align-items: center; gap: 14px; padding: 12px 22px; border-bottom: 1px solid #2f3350; background: #10111b; }
    #cat .ch b { font-size: 18px; white-space: nowrap; } #cat .ch span { color: #9aa0b8; flex: 1; font-size: 13px; }
    #cat .cb { flex: 1; overflow: auto; padding: 6px 22px 40px; }
    #cat .common { margin: 10px 0 4px; color: #c9cce0; font-size: 13px; background: #181a28; border: 1px solid #2f3350; border-radius: 8px; padding: 8px 12px; }
    #cat h2 { margin: 22px 0 8px; font-size: 18px; color: #f9a8d4; border-bottom: 1px solid #2f3350; padding-bottom: 6px; }
    #cat .pg { display: grid; grid-template-columns: repeat(auto-fill, minmax(255px, 1fr)); gap: 10px; grid-auto-flow: dense; }
    #cat section { grid-column: span var(--n); background: #121420; border: 1px solid #23263a; border-radius: 12px; padding: 10px; display: grid; gap: 8px; align-content: start; }
    #cat .ph { display: grid; grid-template-columns: auto auto 1fr; gap: 2px 8px; align-items: center; }
    #cat .ph .no { width: 30px; height: 30px; border-radius: 8px; background: #f472b6; color: #1a1020; display: grid; place-items: center; font-size: 15px; }
    #cat .ph h3 { margin: 0; font-size: 16px; }
    #cat .ph .mt { font-size: 11.5px; color: #fde68a; } #cat .ph .mt.all { color: #86efac; }
    #cat .ph p { grid-column: 1 / -1; margin: 2px 0 0; color: #b5b9cc; font-size: 13px; line-height: 1.5; }
    #cat .sts { display: grid; grid-template-columns: repeat(var(--n), 1fr); gap: 8px; }
    #cat .sc { background: #151724; border: 1px solid #2a2e45; border-radius: 10px; padding: 8px; display: grid; gap: 6px; align-content: start; }
    #cat .pv .thc { height: 112px; }
    #cat .na { height: 112px; display: grid; place-items: center; border-radius: 6px; background: #1c1f30; color: #7d83a0; font-size: 12.5px; text-align: center; padding: 0 10px; }
    #cat .sn { font-size: 13.5px; } #cat .sn b { color: #f472b6; margin-right: 4px; }
    #cat .md { font-size: 12.5px; color: #b5b9cc; line-height: 1.55; }
    .rtabs { display: grid; grid-template-columns: repeat(4, 1fr); gap: 2px; margin: 2px 0 8px; background: #181a28; border-radius: 8px; padding: 3px; }
    .rtabs button { padding: 5px 0; font-size: 11.5px; background: transparent; border-color: transparent; }
    .rtabs button.on { background: #f472b6; color: #1a1020; font-weight: 700; }
    .rt { padding-top: 2px; }
    .thc { position: relative; height: 60px; overflow: hidden; border-radius: 6px; background: radial-gradient(circle at 30% 20%, #3a3350, #171925 70%); }
    .tbox { position: absolute; left: 0; top: 0; container-type: inline-size; transform-origin: 0 0; pointer-events: none; font: 16px var(--font); color: #f4f5fb; line-height: normal; }
    .tw { position: absolute; left: 0; top: 0; width: max-content; }
    </style>
    <button id="fab" class="big">${L('✏️ 編輯版面')}</button><div id="toast" hidden></div>
    <div id="bar" class="pn"></div><div id="left" class="pn"></div><div id="right" class="pn"></div>
    <div id="selbox" hidden><span class="tg"></span></div><div id="rline" hidden></div>
    ${['nw', 'ne', 'sw', 'se', 'n', 's', 'e', 'w', 'rot'].map((h) => `<div class="hd ${h}" data-h="${h}" hidden></div>`).join('')}<div id="adot" hidden></div>
    <div class="g" id="gv" hidden></div><div class="g" id="gh" hidden></div>
    <div id="qbar" hidden>${[['rl', '↺', L('向左轉 90°')], ['rr', '↻', L('向右轉 90°')], ['fx', '⇋', L('左右翻轉')], ['fy', '⇵', L('上下翻轉')]].map(([a, i, t]) => `<button data-q="${a}" title="${t}">${i}</button>`).join('')}</div>
    <div id="cmenu" hidden></div>`;
    const $e = (id) => es.getElementById(id);
    let thumbs = [], thumbTick = 0;
    function makeThumb(id, style, side, extra) {
        const cell = document.createElement('div'); cell.className = 'thc';
        const tb = document.createElement('div'); tb.className = 'tbox'; tb.style.width = `${root.clientWidth}px`;
        const tw = document.createElement('div'); tw.className = 'tw'; tb.appendChild(tw); cell.appendChild(tb);
        if (extra && extra.cc) tw.style.setProperty('--cc', extra.cc);
        let up = () => {};
        try { up = B[id](tw, style, { id, style, thumb: true, text: L('加油！'), ...(extra || {}) }) || (() => {}); } catch (err) { console.warn('hud-demo thumb', id, err); }
        thumbs.push({ side, cell, tb, tw, up, id, style }); return cell;
    }
    function fitThumb(t) {
        const W = t.cell.clientWidth, H = t.cell.clientHeight, w = t.tw.offsetWidth, h = t.tw.offsetHeight; if (!W || !w || !h) return;
        const k = Math.min((W * .9) / w, (H * .84) / h, t.cap || .6);
        t.tb.style.transform = `translate(${(W - w * k) / 2}px, ${(H - h * k) / 2}px) scale(${k})`;
    }
    function fillThumbs(box, side) {
        thumbs = thumbs.filter((t) => t.side !== side);
        box.querySelectorAll('[data-th]').forEach((slot) => { const [id, st] = slot.dataset.th.split('|'); slot.replaceWith(makeThumb(id, st, side, side === 'right' && sel ? optsOf(itemOf(sel)) : null)); });
        requestAnimationFrame(() => thumbs.forEach(fitThumb));
    }
    const bar = $e('bar'), left = $e('left'), right = $e('right'), selbox = $e('selbox'), adot = $e('adot'), rline = $e('rline'), gv = $e('gv'), gh = $e('gh');
    const handles = [...es.querySelectorAll('.hd')];
    for (const pn of [bar, left, right, $e('fab')]) for (const ty of ['keydown', 'keyup', 'keypress', 'wheel', 'pointerdown', 'click', 'dblclick']) pn.addEventListener(ty, (e) => e.stopPropagation());

    // the play area: the same stage, scaled down to sit between the panels
    const stageOrigin = () => { const p = stage.offsetParent || document.body, r = p.getBoundingClientRect(); return { x: r.left + stage.offsetLeft, y: r.top + stage.offsetTop, w: stage.offsetWidth, h: stage.offsetHeight }; };
    function fitStage() {
        stage.style.transition = 'transform .35s cubic-bezier(.2,.9,.25,1)';
        if (!editing) { stage.style.transform = ''; return; }
        const o = stageOrigin();
        const aw = innerWidth - ED.l - ED.r, ah = innerHeight - ED.t - ED.b;
        const k = Math.min(aw / o.w, ah / o.h, 1);
        const dx = ED.l + (aw - o.w * k) / 2 - o.x, dy = ED.t + (ah - o.h * k) / 2 - o.y;
        stage.style.transformOrigin = '0 0';
        stage.style.transform = `translate(${dx}px, ${dy}px) scale(${k})`;
    }
    addEventListener('resize', fitStage);
    const toPct = (cx, cy) => { const r = partsEl.getBoundingClientRect(); return [((cx - r.left) / r.width) * 100, ((cy - r.top) / r.height) * 100]; };
    const toScreen = (x, y) => { const r = partsEl.getBoundingClientRect(); return [r.left + (x / 100) * r.width, r.top + (y / 100) * r.height]; };

    const mirrorVars = () => { for (const k of VARS) edHost.style.setProperty(k, root.style.getPropertyValue(k)); };
    function setEditing(on) {
        editing = on; edHost.classList.toggle('on', on); root.classList.toggle('editing', on); mirrorVars(); document.documentElement.classList.toggle('hd-editing', on); // (css/osu.css: the player's bar hides)
        if (!on) { sel = null; drag = null; }
        const pm = document.getElementById('rp-pause'); if (pm) { pm.style.visibility = on ? 'hidden' : ''; if (on) pm.hidden = true; } // the pause menu would cover the parts
        layoutEd(); drawAll(); updateEdges();
    }
    function select(uid) { sel = uid; drawRight(); drawLayers(); }
    // what the buttons, the right-click menu and the quick buttons do to a part
    function doAct(it, a) {
        if (a === 'dup') return dupSel(); if (a === 'del') return removeSel();
        if (a === 'top' || a === 'up' || a === 'down' || a === 'bottom') return layer(a);
        pushUndo();
        const m = mOf(it.uid);
        if (a === 'cx' || a === 'cy') { const r = m.el.getBoundingClientRect(), [l, t] = toPct(r.left, r.top), [rr, bb] = toPct(r.right, r.bottom); if (a === 'cx') it.x += 50 - (l + rr) / 2; else it.y += 50 - (t + bb) / 2; }
        else if (a === 'fx') it.fx = !it.fx; else if (a === 'fy') it.fy = !it.fy;
        else if (a === 'reset') { it.scale = 1; it.sx = 1; it.sy = 1; it.rot = 0; it.fx = false; it.fy = false; }
        else if (a === 'rsize') { it.scale = 1; it.sx = 1; it.sy = 1; }
        else if (a === 'rrot') it.rot = 0;
        else if (a === 'rpos') { // back where the part first appears
            const p = POS[it.id] || { cx: 50, t: 45 }; it.ax = p.cx != null ? .5 : p.r != null ? 1 : 0; it.ay = p.b != null ? 1 : 0;
            it.x = p.cx != null ? p.cx : p.r != null ? 100 - p.r : p.l; it.y = p.b != null ? 100 - p.b : p.t; }
        else if (a === 'rl' || a === 'rr') { it.rot = ((Math.round((it.rot + (a === 'rl' ? -90 : 90)) / 90) * 90 + 540) % 360) - 180; if (it.rot === -180) it.rot = 180; }
        else if (a[0] === 'r') it.rot = Number(a.slice(1));
        changed(); drawRight();
    }
    // right click on a part (as in lazer's skin editor): a menu of what can be done to it;
    // Shift + right click or a middle click deletes it at once
    const cmenu = $e('cmenu'), qbar = $e('qbar');
    const ANCS = [[0, 0, '↖'], [.5, 0, '↑'], [1, 0, '↗'], [0, .5, '←'], [.5, .5, '·'], [1, .5, '→'], [0, 1, '↙'], [.5, 1, '↓'], [1, 1, '↘']];
    function openMenu(it, x, y) {
        const mi = (a, label, key, cls = '') => `<button class="mi ${cls}" data-m="${a}"><span>${label}</span>${key ? `<kbd>${key}</kbd>` : ''}</button>`;
        cmenu.innerHTML = `${mi('anc', L('錨點（縮放、旋轉的中心）'), '▸')}<div class="sub">${ANCS.map(([ax, ay, i]) => `<button data-anc="${ax},${ay}" class="${it.ax === ax && it.ay === ay ? 'on' : ''}">${i}</button>`).join('')}</div>
            <hr>${mi('rpos', L('重設位置'))}${mi('rrot', L('重設旋轉'))}${mi('rsize', L('重設大小'))}
            <hr>${mi('rl', `↺ ${L('向左轉 90°')}`)}${mi('rr', `↻ ${L('向右轉 90°')}`)}${mi('fx', `⇋ ${L('左右翻轉')}`)}${mi('fy', `⇵ ${L('上下翻轉')}`)}
            <hr>${mi('dup', `⧉ ${L('複製')}`, 'Ctrl+D')}${mi('top', L('移到最上層'))}${mi('bottom', L('移到最下層'))}${mi('hide', L('隱藏'))}
            <hr>${mi('del', `🗑 ${L('刪除')}`, L('Shift+右鍵 · 中鍵 · Del'), 'warn')}`;
        cmenu.hidden = false; cmenu.dataset.uid = it.uid; cmenu.dataset.x = x; cmenu.dataset.y = y; fitMenu();
    }
    // kept on screen (also when the anchor grid opens)
    function fitMenu() {
        const w = cmenu.offsetWidth, h = cmenu.offsetHeight;
        cmenu.style.left = `${Math.max(4, Math.min(Number(cmenu.dataset.x), innerWidth - w - 6))}px`; cmenu.style.top = `${Math.max(4, Math.min(Number(cmenu.dataset.y), innerHeight - h - 6))}px`;
    }
    const closeMenu = () => { cmenu.hidden = true; };
    cmenu.addEventListener('pointerdown', (e) => e.stopPropagation());
    cmenu.addEventListener('contextmenu', (e) => e.preventDefault());
    cmenu.addEventListener('click', (e) => {
        e.stopPropagation();
        const it = itemOf(cmenu.dataset.uid); if (!it) return closeMenu();
        const ab = e.target.closest('[data-anc]');
        if (ab) { pushUndo(); const [ax, ay] = ab.dataset.anc.split(',').map(Number); setAnchor(it, ax, ay); save(); syncRight(); closeMenu(); return; }
        const b = e.target.closest('[data-m]'); if (!b) return;
        const a = b.dataset.m;
        if (a === 'anc') { b.classList.toggle('open'); cmenu.querySelector('.sub').classList.toggle('on'); fitMenu(); return; }
        closeMenu();
        if (a === 'hide') { pushUndo(); it.hide = true; changed(); drawLayers(); return; }
        doAct(it, a);
    });
    for (const qb of qbar.querySelectorAll('button')) qb.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); const it = sel && itemOf(sel); if (it) doAct(it, qb.dataset.q); });
    sh.addEventListener('contextmenu', (e) => {
        if (!editing) return;
        e.preventDefault(); e.stopPropagation();
        const w = e.target.closest && e.target.closest('.w'); if (!w) { closeMenu(); return; }
        const it = itemOf(w.dataset.uid); if (!it) return;
        if (sel !== it.uid) select(it.uid);
        if (e.shiftKey) { closeMenu(); removeSel(); return; }
        openMenu(it, e.clientX, e.clientY);
    });
    sh.addEventListener('auxclick', (e) => { if (editing && e.button === 1) { e.preventDefault(); e.stopPropagation(); } });
    function changed(remount) { if (remount) mount(); else for (const m of mounted) applyItem(m); save(); syncRight(); }
    function restore(json) { store.layouts[store.cur] = JSON.parse(json); state = store.layouts[store.cur]; if (sel && !itemOf(sel)) sel = null; applyGlobals(); mirrorVars(); mount(); save(); drawAll(); }
    const doUndo = () => { if (!undo.length) return; redo.push(JSON.stringify(state)); restore(undo.pop()); };
    const doRedo = () => { if (!redo.length) return; undo.push(JSON.stringify(state)); restore(redo.pop()); };
    const maxZ = () => state.items.reduce((a, i) => Math.max(a, i.z), 0);
    function addPart(id) {
        pushUndo();
        const it = { uid: uidGen(), id, style: partOf(id).styles[0][0], x: 50, y: 50, ax: .5, ay: .5, scale: 1, rot: 0, fx: false, fy: false, op: 1, z: maxZ() + 1 };
        if (id === 'text') it.text = L('加油！');
        state.items.push(it); mount(); save(); select(it.uid); drawPartList(); const lt = left.querySelector('[data-tab="layers"] small'); if (lt) lt.textContent = state.items.length;
    }
    function removeSel() { if (!sel) return; pushUndo(); state.items = state.items.filter((i) => i.uid !== sel); sel = null; mount(); save(); drawAll(); }
    function dupSel() { const it = sel && itemOf(sel); if (!it) return; pushUndo(); const c = { ...it, uid: uidGen(), x: it.x + 2, y: it.y + 2, z: maxZ() + 1 }; state.items.push(c); mount(); save(); select(c.uid); }
    function layer(dir) {
        const it = sel && itemOf(sel); if (!it) return; pushUndo();
        const order = [...state.items].sort((a, b) => a.z - b.z); const k = order.indexOf(it); order.splice(k, 1);
        const to = dir === 'top' ? order.length : dir === 'bottom' ? 0 : Math.max(0, Math.min(order.length, k + (dir === 'up' ? 1 : -1)));
        order.splice(to, 0, it); order.forEach((x, i) => { x.z = i; }); changed(); drawLayers();
    }
    // a new origin keeps the part where it is on screen
    function setAnchor(it, ax, ay) {
        const m = mOf(it.uid); if (!m) return;
        const W = partsEl.clientWidth, H = partsEl.clientHeight, w = m.el.offsetWidth, h = m.el.offsetHeight;
        const lx = (ax - it.ax) * w * it.scale * (it.sx ?? 1) * (it.fx ? -1 : 1), ly = (ay - it.ay) * h * it.scale * (it.sy ?? 1) * (it.fy ? -1 : 1);
        const r = (it.rot * Math.PI) / 180;
        it.x += ((lx * Math.cos(r) - ly * Math.sin(r)) / W) * 100; it.y += ((lx * Math.sin(r) + ly * Math.cos(r)) / H) * 100;
        it.ax = ax; it.ay = ay; applyItem(m);
    }
    // snapping: the part's edges and middle to the screen's edges and middle, then the grid
    function snapMove(m, free) {
        const it = m.it; let gx = null, gy = null;
        if (ui.grid > 0 && !free) { it.x = Math.round(it.x / ui.grid) * ui.grid; it.y = Math.round(it.y / ui.grid) * ui.grid; }
        applyItem(m);
        if (!ui.snap || free) return [null, null];
        const r = m.el.getBoundingClientRect(), [l, t] = toPct(r.left, r.top), [rr, bb] = toPct(r.right, r.bottom);
        const th = 0.9;
        const best = (cands) => cands.reduce((b, c) => (Math.abs(c[0]) < th && (!b || Math.abs(c[0]) < Math.abs(b[0])) ? c : b), null);
        const bx = best([[0 - l, 0], [100 - rr, 100], [50 - (l + rr) / 2, 50], [50 - l, 50], [50 - rr, 50]]);
        const by = best([[0 - t, 0], [100 - bb, 100], [50 - (t + bb) / 2, 50], [50 - t, 50], [50 - bb, 50]]);
        if (bx) { it.x += bx[0]; gx = bx[1]; }
        if (by) { it.y += by[0]; gy = by[1]; }
        applyItem(m); return [gx, gy];
    }
    function showGuides(gx, gy) {
        const r = partsEl.getBoundingClientRect();
        gv.hidden = gx == null; gh.hidden = gy == null;
        if (gx != null) Object.assign(gv.style, { left: `${r.left + (gx / 100) * r.width - 0.5}px`, top: `${r.top}px`, width: '1px', height: `${r.height}px` });
        if (gy != null) Object.assign(gh.style, { left: `${r.left}px`, top: `${r.top + (gy / 100) * r.height - 0.5}px`, width: `${r.width}px`, height: '1px' });
    }

    // pointer: click a part to select it, drag to move; corner handles resize, the round one rotates
    sh.addEventListener('pointerdown', (e) => {
        if (editing && e.button !== 2) closeMenu();
        if (editing && e.button === 1) { e.preventDefault(); e.stopPropagation(); const w = e.target.closest && e.target.closest('.w'); const it = w && itemOf(w.dataset.uid); if (it) { select(it.uid); removeSel(); } return; }
        if (!editing || e.button !== 0) return;
        e.stopPropagation(); e.preventDefault();
        const w = e.target.closest && e.target.closest('.w');
        if (!w) { select(null); return; }
        const it = itemOf(w.dataset.uid); if (!it) return;
        if (sel !== it.uid) select(it.uid);
        const [px, py] = toPct(e.clientX, e.clientY);
        drag = { kind: 'move', it, ox: it.x - px, oy: it.y - py, started: false };
    });
    // a click on the play area pauses the replay; while editing, clicks are only for the parts
    for (const ty of ['click', 'dblclick', 'mousedown']) sh.addEventListener(ty, (e) => { if (editing) e.stopPropagation(); });
    for (const hd of handles) hd.addEventListener('pointerdown', (e) => {
        e.stopPropagation(); e.preventDefault();
        const it = sel && itemOf(sel); if (!it) return;
        const [cx, cy] = toScreen(it.x, it.y);
        const h = hd.dataset.h, r = (it.rot * Math.PI) / 180;
        if (h === 'rot') drag = { kind: 'rot', it, cx, cy, r0: it.rot, a0: (Math.atan2(e.clientY - cy, e.clientX - cx) * 180) / Math.PI, started: false };
        else if (h.length === 1) { // a side: stretch along the part's own width or height
            const u = h === 'e' || h === 'w' ? [Math.cos(r), Math.sin(r)] : [-Math.sin(r), Math.cos(r)];
            const key = h === 'e' || h === 'w' ? 'sx' : 'sy';
            drag = { kind: 'stretch', key, u, it, cx, cy, s0: it[key] ?? 1, d0: Math.max(4, Math.abs((e.clientX - cx) * u[0] + (e.clientY - cy) * u[1])), started: false };
        } else drag = { kind: 'scale', it, cx, cy, s0: it.scale, d0: Math.max(4, Math.hypot(e.clientX - cx, e.clientY - cy)), started: false };
    });
    const onMove = (e) => {
        if (!drag) return;
        e.preventDefault();
        if (!drag.started) { pushUndo(); drag.started = true; }
        const it = drag.it, m = mOf(it.uid); if (!m) return;
        if (drag.kind === 'move') {
            const [px, py] = toPct(e.clientX, e.clientY);
            it.x = px + drag.ox; it.y = py + drag.oy;
            const [gx, gy] = snapMove(m, e.altKey); showGuides(gx, gy);
        } else if (drag.kind === 'scale') {
            let s = (drag.s0 * Math.hypot(e.clientX - drag.cx, e.clientY - drag.cy)) / drag.d0;
            if (!e.altKey) s = Math.round(s * 20) / 20;
            it.scale = Math.max(.25, Math.min(4, s)); applyItem(m);
        } else if (drag.kind === 'stretch') {
            let s = (drag.s0 * Math.abs((e.clientX - drag.cx) * drag.u[0] + (e.clientY - drag.cy) * drag.u[1])) / drag.d0;
            if (!e.altKey) s = Math.round(s * 20) / 20;
            it[drag.key] = Math.max(.2, Math.min(5, s)); applyItem(m);
        } else {
            let a = drag.r0 + (Math.atan2(e.clientY - drag.cy, e.clientX - drag.cx) * 180) / Math.PI - drag.a0;
            a = ((((a + 180) % 360) + 360) % 360) - 180;
            if (e.shiftKey) a = Math.round(a / 15) * 15; else if (!e.altKey) { const n = Math.round(a / 45) * 45; if (Math.abs(a - n) < 4) a = n; }
            it.rot = Math.round(a * 10) / 10; applyItem(m);
        }
        syncRight();
    };
    const onUp = () => { if (!drag) return; const was = drag.started; drag = null; gv.hidden = gh.hidden = true; if (was) { save(); syncRight(); } };
    addEventListener('pointermove', onMove, true); addEventListener('pointerup', onUp, true);

    // keys while editing (the player's own keys are kept from seeking under the parts)
    const onKey = (e) => {
        if (!editing) return;
        const tg = e.composedPath()[0];
        if (tg && /^(INPUT|SELECT|TEXTAREA)$/.test(tg.tagName)) return;
        const ctrl = e.ctrlKey || e.metaKey, k = e.key;
        let done = true;
        if (ctrl && k.toLowerCase() === 'z') (e.shiftKey ? doRedo : doUndo)();
        else if (ctrl && k.toLowerCase() === 'y') doRedo();
        else if (ctrl && k.toLowerCase() === 'd') dupSel();
        else if (k === 'Escape') { if (!cmenu.hidden) closeMenu(); else if (sel) select(null); else setEditing(false); }
        else if ((k === 'Delete' || k === 'Backspace') && sel) removeSel();
        else if (k.startsWith('Arrow') && sel) {
            const it = itemOf(sel), st = e.shiftKey ? 1 : 0.1; pushUndo();
            if (k === 'ArrowLeft') it.x -= st; if (k === 'ArrowRight') it.x += st; if (k === 'ArrowUp') it.y -= st; if (k === 'ArrowDown') it.y += st;
            it.x = Math.round(it.x * 10) / 10; it.y = Math.round(it.y * 10) / 10; changed();
        } else done = false;
        if (done) { e.preventDefault(); e.stopImmediatePropagation(); }
    };
    addEventListener('keydown', onKey, true);

    // ---------- panels ----------
    const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const segBtns = (g, cur, opts) => opts.map(([v, l]) => `<button data-g="${g}" data-v="${v}" class="${cur === v ? 'on' : ''}">${l}</button>`).join('');
    function drawBar() {
        lastPlay = '';
        bar.innerHTML = `<b style="font-size:14px">${L('✏️ 編輯版面')}</b><button id="done" class="on">${L('完成')}</button><span class="sep"></span>
            <button id="undo" ${undo.length ? '' : 'disabled'} title="Ctrl+Z">${L('↶ 復原')}</button><button id="redo" ${redo.length ? '' : 'disabled'} title="Ctrl+Y">${L('↷ 重做')}</button><span class="sep"></span>
            <button id="play" style="width:34px">▶</button><input id="time" type="range" min="0" max="1000" value="0"><span class="sep"></span>
            <span style="color:#9aa0b8">${L('格線')}</span><select id="grid">${[[0, L('關')], [1, '1%'], [2.5, '2.5%'], [5, '5%']].map(([v, l]) => `<option value="${v}" ${ui.grid === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
            <label style="display:flex;gap:4px;align-items:center;white-space:nowrap"><input type="checkbox" id="snap" ${ui.snap ? 'checked' : ''}>${L('貼齊邊緣與中線')}</label><span class="sep"></span><button id="catb">${L('📋 元件清單')}</button>
`;
    }
    // parts sorted into groups, so a growing list stays easy to read
    const CATS = [['score', L('分數與評級')], ['judge', L('判定與誤差')], ['map', L('譜面與進度')], ['play', L('按鍵與操作')], ['stats', L('統計圖表')], ['player', L('玩家與資訊')], ['deco', L('裝飾與文字')]];
    const CAT_OF = { score: 'score', acc: 'score', combo: 'score', pp: 'score', diff: 'score', fc: 'score', mile: 'score', next: 'score', judg: 'judge', he: 'judge', pop: 'judge', el: 'judge', acccurve: 'judge',
        map: 'map', time: 'map', hp: 'map', prog: 'map', brk: 'map', sect: 'map', keys: 'play', tbpm: 'play', cursor: 'play', cgraph: 'stats', scatter: 'stats', minifield: 'stats', slider: 'stats', mcols: 'stats', mtime: 'stats', tkat: 'stats', cfruit: 'stats',
        player: 'player', lb: 'player', info: 'player', mods: 'player', text: 'deco', spec: 'deco', vinyl: 'deco' };
    const catOf = (p) => CAT_OF[p.id] || 'deco';
    const MODE_NAME = ['std', 'taiko', 'catch', 'mania'][MODE] || 'std';
    // the user picked arrangement C (icon rail + drawer) on 2026-12-04; A and B stay only until the real build
    const ICON = { all: '🔍', score: '🏆', judge: '🎯', map: '🗺️', play: '⌨️', stats: '📊', player: '👤', deco: '✨', look: '🎨', layers: '🗂️' };
    const SHORT = { all: L('全部'), score: L('分數'), judge: L('判定'), map: L('譜面'), play: L('按鍵'), stats: L('統計'), player: L('玩家'), deco: L('裝飾'), look: L('外觀'), layers: L('圖層') };
    // the panel widths (icon rail, plus the drawer when one is open); the stage fills what is left
    function layoutEd() {
        ED.l = ui.drawer ? 92 + 290 : 92;
        ED.r = 300;
        left.style.width = `${ED.l - 16}px`;
        edHost.classList.add('vC');
        fitStage();
    }
    const lookHtml = () => `<h4>${L('我的版面（{0}）', MODE_NAME)}</h4>
            <div class="row"><select id="lay" class="grow">${store.layouts.map((l, i) => `<option value="${i}" ${i === store.cur ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select></div>
            <div class="row"><input type="text" id="lname" class="grow" value="${esc(state.name)}" placeholder="${L('版面名稱')}"></div>
            <div class="row"><button id="lnew">${L('＋ 新版面')}</button><button id="ldup">${L('複製')}</button><button id="ldel" class="${delArm ? 'warn' : ''}" ${store.layouts.length > 1 ? '' : 'disabled'}>${delArm ? L('確定刪除？') : L('刪除')}</button></div>
            <h4>${L('換成預設版面（可復原）')}</h4><div class="pres">${Object.keys(PRESETS).map((k) => `<button data-preset="${k}">${esc(L(k))}</button>`).join('')}</div>
            <h4>${L('整體外觀')}</h4>
            <div class="kv2"><span>${L('主題色')}</span><div class="row">${segBtns('accent', state.accent, [['bg', L('背景取色')], ['site', L('網站')], ['custom', L('自選')]])}${state.accent === 'custom' ? `<input type="color" id="cc" value="${state.custom}">` : ''}</div>
            <span>${L('卡片底')}</span><div class="row">${segBtns('base', state.base, [['glass', L('玻璃')], ['map', L('譜面背景')], ['solid', L('實色')], ['none', L('無框')]])}</div>
            <span>${L('數字')}</span><div class="row">${segBtns('numbers', state.numbers, [['roll', L('用滾的')], ['jump', L('直接跳')]])}</div>
            <span>${L('跟拍子閃')}</span><select data-gs="pulse">${[['off', L('關')], ['weak', L('弱')], ['normal', L('一般')], ['strong', L('強')], ['kiai', L('只在 kiai')]].map(([v, l]) => `<option value="${v}" ${state.pulse === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
            <span>${L('字型')}</span><select data-gs="font">${[['sans', L('預設')], ['rubik', L('Rubik 粗圓')], ['comfortaa', L('Comfortaa 圓體')], ['quicksand', 'Quicksand'], ['robotomono', L('Roboto 等寬')], ['mono', L('等寬')], ['serif', L('襯線')], ['round', L('圓潤')]].map(([v, l]) => `<option value="${v}" ${state.font === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>`;
    const searchHtml = () => `<div class="sticky"><input type="search" id="q" placeholder="${L('🔍 搜尋元件或樣式')}" value="${esc(ui.q || '')}"></div>`;
    function drawLeft() {
        {
            const d = ui.drawer || '';
            const rail = [['all'], ...CATS.map(([c]) => [c]), ['sep'], ['look'], ['layers']];
            const isCat = d && d !== 'look' && d !== 'layers';
            left.innerHTML = `<div class="rail">${rail.map(([c]) => (c === 'sep' ? '<i class="rsep"></i>' : `<button data-rail="${c}" class="${d === c ? 'on' : ''}" title="${c === 'all' ? L('全部元件（可搜尋）') : (CATS.find((x) => x[0] === c) || [0, c === 'look' ? L('版面與外觀') : L('圖層')])[1]}"><b>${ICON[c]}</b><span>${SHORT[c]}${c === 'layers' ? ` ${state.items.length}` : ''}</span></button>`)).join('')}</div>
                ${d ? `<div class="drawer"><div class="dh"><b>${d === 'all' ? L('全部元件') : d === 'look' ? L('版面與外觀') : d === 'layers' ? L('圖層（{0}）', state.items.length) : CATS.find((x) => x[0] === d)[1]}</b><button data-rail="${d}" title="${L('收起')}">✕</button></div>
                <div class="tbody">${d === 'all' ? searchHtml() : ''}${isCat ? '<div id="plist"></div>' : d === 'look' ? lookHtml() : `<div class="note" style="margin:8px 0">${L('上面的蓋住下面的。')}</div><div id="layers"></div>`}</div></div>` : ''}`;
            if (isCat) drawPartList(); else thumbs = thumbs.filter((t) => t.side !== 'left');
            drawLayers(); return;
        }
    }
    function drawPartList() {
        const box = left.querySelector('#plist'); if (!box) return;
        const q = ui.drawer !== 'all' ? '' : (ui.q || '').trim().toLowerCase(), cat = ui.drawer || 'all';
        const used = {}; for (const i of state.items) used[i.id] = (used[i.id] || 0) + 1;
        const list = PARTS.filter(inMode).filter((p) => (q ? (p.name + p.styles.map((x) => x[1]).join(' ')).toLowerCase().includes(q) : cat === 'all' || catOf(p) === cat));
        const card = (p) => `<div class="addc" data-add="${p.id}" title="${esc(L('{0}：{1}', p.name, p.styles.map((x) => x[1]).join(L('、'))))}"><i data-th="${p.id}|${p.styles[0][0]}"></i><span>${esc(p.name)}</span><div class="meta">${p.styles.length > 1 ? `<small>${L('{0} 種樣式', p.styles.length)}</small>` : '<small></small>'}${used[p.id] ? `<em>${L('已放 {0}', used[p.id])}</em>` : ''}</div></div>`;
        const heads = cat === 'all';
        box.innerHTML = CATS.map(([c, l]) => [c, l, list.filter((p) => catOf(p) === c)]).filter((g) => g[2].length).map(([c, l, ps]) => `${heads ? `<h4>${l}<small>${ps.length}</small></h4>` : ''}<div class="adds">${ps.map(card).join('')}</div>`).join('')
            || `<div class="note" style="margin-top:12px">${L('找不到符合的元件。')}</div>`;
        fillThumbs(box, 'left');
    }
    function drawLayers() {
        const box = es.querySelector('#layers'); if (!box) return;
        box.innerHTML = [...state.items].sort((a, b) => b.z - a.z).map((it) => `<div class="ly ${it.uid === sel ? 'sel' : ''} ${it.hide ? 'hid' : ''}" data-uid="${it.uid}"><span class="n">${esc(partOf(it.id).name)} <small>${esc(styleName(it))}</small></span><button data-eye title="${L('顯示 / 隱藏')}">${it.hide ? '🙈' : '👁'}</button></div>`).join('') || `<div class="note">${L('畫面上還沒有元件。')}</div>`;
    }
    // settings a part has besides its style (stored on the item)
    const OPT_KEYS = ['pp', 'cc', 'text', 'tsize', 'tcol', 'tfont', 'tbold', 'tital', 'tfx'];
    const optsOf = (it) => (it ? Object.fromEntries(OPT_KEYS.filter((k) => it[k] !== undefined).map((k) => [k, it[k]])) : {});
    const CURVE_OPT = [['cc', 'color', L('難度曲線顏色')]];
    const OPTS = {
        score: () => [['pp', 'check', L('顯示 PP')]],
        map: (it) => (['card', 'strain'].includes(it.style) ? CURVE_OPT : []),
        brk: (it) => (it.style === 'bar' ? CURVE_OPT : []),
        prog: (it) => (it.style !== 'bar' ? CURVE_OPT : []),
        time: (it) => (it.style === 'all' ? CURVE_OPT : []),
        text: () => [['tsize', 'range', L('大小'), .5, 5, .1, 1.1], ['tcol', 'color', L('顏色')], ['tfont', 'select', L('字型'), FONTS], ['tbold', 'check', L('粗體')], ['tital', 'check', L('斜體')], ['tfx', 'select', L('動態效果'), TFX]],
    };
    const accHex = () => { const m = (getComputedStyle(root).getPropertyValue('--acc') || '').match(/\d+/g); return m ? '#' + m.slice(0, 3).map((v) => Number(v).toString(16).padStart(2, '0')).join('') : '#f472b6'; };
    function optsHtml(it) {
        const list = (OPTS[it.id] || (() => []))(it); if (!list.length) return '';
        const val = (k) => (k === 'pp' ? scorePp(it.style, it) : k === 'tbold' ? it.tbold !== false : it[k]);
        return `<div class="opts"><div class="mini-l" style="text-align:left;margin:8px 0 4px">${L('元件設定')}</div>${list.map(([k, type, label, a, b, c, d]) => {
            if (type === 'check') return `<label class="op"><input type="checkbox" data-opt="${k}" ${val(k) ? 'checked' : ''}><span>${label}</span></label>`;
            if (type === 'color') return `<div class="op"><span>${label}</span><input type="color" data-opt="${k}" value="${it[k] || (k === 'tcol' ? '#ffffff' : accHex())}">${it[k] ? `<button data-optclear="${k}">${k === 'tcol' ? L('用預設') : L('跟主題色')}</button>` : `<small>${k === 'tcol' ? L('預設') : L('跟主題色')}</small>`}</div>`;
            if (type === 'select') return `<div class="op"><span>${label}</span><select data-opt="${k}">${a.map(([v, l]) => `<option value="${v}" ${(it[k] || (k === 'tfx' ? 'none' : '')) === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>`;
            if (type === 'range') return `<div class="op"><span>${label}</span><input type="range" data-opt="${k}" min="${a}" max="${b}" step="${c}" value="${it[k] ?? d}"><b class="tn">${(it[k] ?? d).toFixed(1)}</b></div>`;
            return ''; }).join('')}</div>`;
    }
    const num = (f, v, step, w) => `<input type="number" data-f="${f}" step="${step}" value="${v}" style="${w ? `width:${w}px` : ''}">`;
    const slideRow = (lab, f, min, max, step, v, unit) => `<span>${lab}</span><input type="range" data-f="${f}R" min="${min}" max="${max}" step="${step}" value="${v}">${num(f, v, step, 54)}<i>${unit}</i>`;
    const RT = { style: L('樣式'), pos: L('位置大小'), rot: L('旋轉翻轉'), more: L('透明圖層') };
    // the right panel shows one tab (樣式 / 位置大小 / 旋轉翻轉 / 透明圖層) at a time
    const sec = (k, body) => ((ui.rtab || 'style') === k ? `<div class="sb rt">${body}</div>` : '');
    function drawRight() {
        const it = sel && itemOf(sel);
        if (!it) {
            thumbs = thumbs.filter((t) => t.side !== 'right');
            right.innerHTML = `<h3 style="margin:10px 0 4px">${L('調整元件')}</h3><div class="note">${L('點畫面上的元件來選它（或在左邊 🗂️ 圖層裡點）。')}<br>${L('要放新的元件，點左邊的分類圖示。')}</div>
                <details open><summary>${L('滑鼠')}</summary><div class="sb note">${L('拖曳：移動')}<br>${L('四個角：放大縮小')}<br>${L('四邊的圓點：拉寬、拉高')}<br>${L('上面的圓點：旋轉（{0} 每 15°）', '<kbd>Shift</kbd>')}<br>${L('按住 {0}：不貼齊', '<kbd>Alt</kbd>')}<br>${L('右鍵：選單（錨點、重設、翻轉、圖層、刪除）')}<br>${L('Shift＋右鍵、中鍵：刪除')}</div></details>
                <details><summary>${L('鍵盤')}</summary><div class="sb note"><kbd>←↑→↓</kbd> ${L('微調（{0} 移多一點）', '<kbd>Shift</kbd>')}<br><kbd>Delete</kbd> ${L('刪除')}　<kbd>Ctrl+D</kbd> ${L('複製')}<br><kbd>Ctrl+Z</kbd> ${L('復原')}　<kbd>Ctrl+Y</kbd> ${L('重做')}<br><kbd>Esc</kbd> ${L('取消選取 / 結束編輯')}<br><kbd>${L('空白鍵')}</kbd> ${L('播放 / 暫停')}</div></details>`;
            drawLayers(); return;
        }
        const p = partOf(it.id);
        const A = [0, .5, 1];
        right.innerHTML = `<div class="rh"><h3>${esc(p.name)}</h3><button data-act="dup" title="${L('複製一個（Ctrl+D）')}">⧉</button><button data-act="del" class="warn" title="${L('刪除（Delete）')}">🗑</button></div>
            <div class="rtabs">${Object.entries(RT).map(([k, l]) => `<button data-rt="${k}" class="${(ui.rtab || 'style') === k ? 'on' : ''}">${l}</button>`).join('')}</div>
            ${sec('style', `<div class="adds">${p.styles.map(([v, l]) => `<div class="addc ${it.style === v ? 'on' : ''}" data-style="${v}" title="${esc(l)}"><i data-th="${it.id}|${v}"></i><span>${esc(l)}</span></div>`).join('')}</div>
                ${it.id === 'text' ? `<div class="row" style="margin-top:6px"><input type="text" data-f="text" class="grow" value="${esc(it.text ?? '')}" placeholder="${L('要顯示的文字')}"></div>` : ''}${optsHtml(it)}`, true)}
            ${sec('pos', `<div class="pos2"><div><div class="kv"><span>X</span>${num('x', it.x.toFixed(1), .1, 62)}<i>%</i><span>Y</span>${num('y', it.y.toFixed(1), .1, 62)}<i>%</i></div>
                <div class="row" style="margin-top:4px"><button data-act="cx">${L('↔ 置中')}</button><button data-act="cy">${L('↕ 置中')}</button></div></div>
                <div title="${L('錨點：縮放、旋轉的中心')}"><div class="mini-l">${L('錨點')}</div><div class="anc">${A.map((ay) => A.map((ax) => `<button data-anc="${ax},${ay}" class="${it.ax === ax && it.ay === ay ? 'on' : ''}">·</button>`).join('')).join('')}</div></div></div>
                <div class="sl">${slideRow(L('大小'), 'scale', 25, 400, 5, Math.round(it.scale * 100), '%')}${slideRow(L('寬'), 'sx', 20, 400, 5, Math.round((it.sx ?? 1) * 100), '%')}${slideRow(L('高'), 'sy', 20, 400, 5, Math.round((it.sy ?? 1) * 100), '%')}</div>`, true)}
            ${sec('rot', `<div class="sl">${slideRow(L('旋轉'), 'rot', -180, 180, 1, it.rot, '°')}</div>
                <div class="row"><button data-act="r0">0°</button><button data-act="r-90">−90°</button><button data-act="r90">90°</button><button data-act="r180">180°</button></div>
                <div class="row"><button data-act="fx" class="${it.fx ? 'on' : ''}">${L('⇋ 左右翻轉')}</button><button data-act="fy" class="${it.fy ? 'on' : ''}">${L('⇵ 上下翻轉')}</button></div>`, false)}
            ${sec('more', `<div class="sl"><span>${L('透明')}</span><input type="range" data-f="opR" min="10" max="100" step="5" value="${Math.round(it.op * 100)}"><b data-o>${Math.round(it.op * 100)}%</b><i></i></div>
                <div class="row"><button data-act="top">${L('最上層')}</button><button data-act="up">${L('上移')}</button><button data-act="down">${L('下移')}</button><button data-act="bottom">${L('最下層')}</button></div>`, false)}
            <div class="row" style="margin-top:10px"><button data-act="reset" class="grow">${L('重設大小、旋轉、翻轉')}</button></div>`;
        fillThumbs(right, 'right');
    }
    function syncRight() {
        const it = sel && itemOf(sel); if (!it) return;
        const set = (f, v) => { const el = right.querySelector(`[data-f="${f}"]`); if (el && el !== es.activeElement) el.value = v; };
        set('x', it.x.toFixed(1)); set('y', it.y.toFixed(1)); set('scale', Math.round(it.scale * 100)); set('scaleR', Math.round(it.scale * 100)); set('rot', it.rot); set('rotR', it.rot); set('sx', Math.round((it.sx ?? 1) * 100)); set('sxR', Math.round((it.sx ?? 1) * 100)); set('sy', Math.round((it.sy ?? 1) * 100)); set('syR', Math.round((it.sy ?? 1) * 100)); set('opR', Math.round(it.op * 100));
        const o = right.querySelector('[data-o]'); if (o) o.textContent = `${Math.round(it.op * 100)}%`;
        right.querySelectorAll('[data-anc]').forEach((b) => { b.classList.toggle('on', b.dataset.anc === `${it.ax},${it.ay}`); });
    }
    function drawAll() { if (!editing) return; drawBar(); drawLeft(); drawRight(); }

    // ---------- the catalogue: every part, every style, with live pictures and what moves ----------
    const PDESC = {
        player: L('玩家頭像、名字、國旗、pp 與排名（資料來自玩家頁）。'), score: L('目前分數。每一種樣式都可以在設定裡選要不要顯示 PP（這頁的預覽都打開了）。'), acc: L('準確率與評級。'), combo: L('目前的 combo。'), judg: L('每一種判定的次數（各模式用自己的判定名稱）。'),
        he: L('每一下打得太早或太晚（打擊誤差）與 UR。'), keys: L('按鍵：按下狀態、按了幾次、每秒按幾下。'), lb: L('排行榜與你目前的名次。'), map: L('歌名、難度、圖譜數值與歌曲進度。有難度曲線的樣式，曲線顏色可以自己選。'), pp: L('即時 pp（mania 以外另有「如果目前都沒 miss」的 FC pp）。'),
        hp: L('血條（和遊戲畫面一樣：重播裡遊戲記下的血量，taiko 從空的開始慢慢加）。'), acccurve: L('準確率隨時間的變化。'), pop: L('打到不是最高判定時跳出的判定字。'), el: L('打得太早 / 太晚時的大字提示。'), tbpm: L('你敲擊的速度（換算成 BPM）和譜面本身的速度。'),
        diff: L('和前一名 / 第一名的分數差。'), fc: L('目前還是不是 Full Combo。'), mile: L('每 100 combo 在畫面中央出現的大數字。'), mods: L('這次用的 Mod。圖示用訪客皮膚的 selection-mod 圖（皮膚沒有就用 stable 預設圖）。這頁示範用 HD HR DT FL。'), time: L('歌曲剩下的時間。「時間＋曲線＋休息」把剩餘時間、難度曲線和休息倒數合在一起。'), text: L('訪客自己輸入的文字。可以調大小、顏色、字型、粗體 / 斜體和動態效果（下面示範各種效果）。'),
        spec: L('跟著音樂動的頻譜。'), vinyl: L('旋轉的唱片（中間是譜面封面）。'), brk: L('休息時間（break）出現的倒數。卡片樣式附整首歌的難度曲線（顏色可選）。'), prog: L('歌曲進度，並標出 miss 和 100 發生的位置。有難度曲線的樣式，曲線顏色可選。'), cgraph: L('整首歌的 combo 變化圖。'),
        scatter: L('每一下點擊時游標離圓心多遠、偏哪邊。'), minifield: L('縮小版的遊戲畫面。'), sect: L('目前這一段有多難（每秒物件數，對比整首最難的地方）。'), next: L('要升到下一個評級還需要幾個最高判定，或已經不可能。'),
        slider: L('滑條頭、滑條點、滑條尾各自的成功率。'), cursor: L('游標（catch 是接盤）的移動速度和移動總距離。'), info: L('遊玩日期、Mod 和分數倍率。'), mcols: L('每一軌的判定比例與準確率，加上長條（LN）成功率。'), mtime: L('每一軌的打擊時間：中線以上是太早、以下是太晚，顏色是判定。'),
        tkat: L('咚（紅）、咔（藍）各自的準確率，以及連打和氣球打了幾下。'), cfruit: L('水果、水滴、小水滴各自接到的比例。'),
    };
    if (MODE === 2) PDESC.he = L('每接到一個就亮一格：水果藍色、水滴綠色、小水滴橘色，沒接到是紅色（跟 stable 一樣）。');
    const MDESC = {
        'player|card': L('不會動。'), 'player|name': L('不會動。'), 'player|banner': L('背景是譜面圖；右上的名次（#）會跟著現在的名次變。'), 'player|stats': L('大字名次跟著現在的名次變，其他不動。'),
        'score|odo': L('每一位數字像里程表一樣往上滾。下面 4 個小點跟拍子輪流亮（每小節第一拍比較大）。kiai 時數字的光暈跟拍子閃。'),
        'score|skin': L('用皮膚的數字圖，數字直接換，沒有動畫。PP 數字平滑變化。'), 'score|mini': L('數字很快地平滑往上加（約 0.1 秒）。'), 'score|card': L('和「里程表滾動」一樣，放在卡片裡，預設顯示 PP。'),
        'acc|slot': L('準確率數字平滑變化。評級改變時，字母像拉霸一樣滾到新的字母（會稍微彈一下）。'), 'acc|ring': L('圓環長度代表 80%~100% 的準確率，平滑伸縮。評級改變時，字母從大縮回原本大小並淡入。'),
        'acc|num': L('數字平滑變化。'), 'acc|bar': L('比例條即時隨判定伸縮；中間的綠 / 紅條表示上一下讓準確率升或降多少。'), 'acc|mono': L('準確率和 pp 平滑變化，評級直接換字。'),
        'combo|bounce': L('每次 combo 增加時放大一下再縮回（0.18 秒）。斷 combo 時左右抖動、變紅，0.4 秒內恢復。'), 'combo|skin': L('皮膚數字。每次 combo 增加時放大一點再縮回。'),
        'combo|beat': L('跟著拍子脈動（kiai 時更大）。斷 combo 時一樣會抖動、變紅。'), 'combo|mono': L('數字直接換。斷 combo 時變紅 0.4 秒。'),
        'judg|bars': L('數字增加時那一列會閃一下、數字放大再縮回。100 / 50 / miss 閃得比 300 更大、更久。'), 'judg|pills': L('和「色條」一樣的閃動，排成一橫排。'),
        'judg|pie': L('圓餅比例即時更新，不閃。'), 'judg|skin': L('皮膚數字，直接換。'), 'judg|underline': L('數字直接換，不閃。'), 'judg|xunit': L('數字直接換，不閃。'), 'judg|mono': L('數字直接換，不閃；最後一格是滑條斷的次數（sb）。'),
        'judg|list': L('整排數字直接更新，不閃。'),
        'he|bar': L('每打一下，條上出現一根刻度，剛出現時比較長，3 秒內淡掉。白色三角形平滑移到最近 10 下的平均位置。UR 數字平滑變化。'),
        'he|arc': L('和「橫條」一樣，但刻度排在弧形上，平均位置的指針會轉。'), 'he|line': L('每一下是一個點，從右往左流過 8 秒，越舊越淡。'), 'he|ur': L('只有 UR 數字，平滑變化。'),
        'he|hist': L('誤差分布長條圖，打越多下長得越高。UR 數字平滑變化。'), 'he|visual': L('刻度落在彩虹色區間上並淡出；下面每格的次數即時更新；箭頭跟著平均位置移動。'),
        'he|stack': L('粗的彩色刻度，3 秒內淡出（顏色依誤差大小）；三角形指出平均位置。'), 'he|glow': L('會發光的刻度，3 秒內淡出；上方箭頭跟著平均位置移動。'),
        'keys|h': L('按下時按鍵變亮；左邊的軌跡條往左流（按住越久條越長）。上面顯示每秒按幾下。'), 'keys|v': L('和橫向一樣，但軌跡往上流。'), 'keys|caps': L('只有按鍵，按下時變亮、次數增加。'),
        'keys|chart': L('每 0.5 秒一根長條，往左流，最新的一根是主題色。'), 'keys|bpm': L('軌跡往左流，右邊顯示每個鍵目前的 BPM。'), 'keys|count': L('最近 0.8 秒按越多下，左邊亮起的小方塊越多。'),
        'lb|cards': L('超車時，你的卡片滑到新位置，並有一圈白光擴散。'), 'lb|stable': L('和卡片一樣的滑動與白光，外觀像 stable 的排行榜。'), 'lb|near': L('只顯示前一名、你、後一名和分差；超車時你那一列閃一下。'),
        'map|card': L('難度曲線從左往右填滿；白色進度線跟拍子變亮。歌名太長時會左右捲動。'), 'map|pie': L('進度圓慢慢填滿，旁邊是剩餘時間。'), 'map|top': L('畫面最上面的細進度條，慢慢變長。'),
        'map|banner': L('不會動（歌名太長時會左右捲動）。'), 'map|labels': L('不會動（歌名太長時會左右捲動）。'), 'map|pill': L('BPM 數字跟著譜面變。'), 'map|overlay': L('上方細條是進度，BPM 數字跟著譜面變。'),
        'map|strain': L('難度曲線從左往右填成粉紅色；pp 平滑變化；下面判定數字直接換。'), 'map|mini': L('圓圈進度慢慢填滿，中間是經過的時間。'),
        'pp|card': L('pp 和 FC 時 pp 平滑變化；下面的細條是「現在 pp / FC pp」。'), 'pp|num': L('數字平滑變化。'), 'pp|strip': L('pp 平滑變化；評級和判定數直接換；最下面細條是歌曲進度。'),
        'pp|box': L('和長條一樣，白框外觀，沒有評級。'), 'pp|pill': L('pp 平滑變化，判定方塊數字直接換。'), 'pp|bgpill': L('pp 平滑變化（到小數一位），判定數字直接換。'), 'pp|graph': L('折線圖隨時間畫出 pp；粉紅虛線是 FC 時 pp；紅線是現在的時間。'),
        'hp|skin': L('用皮膚的血條圖，長度平滑變化。'), 'hp|line': L('細線長度平滑變化，跟拍子發光；血量低時變黃、變紅。'), 'hp|ecg': L('心電圖：每一拍跳一下，波越高代表血越多，從右往左流 3 秒；血量低時變黃、變紅。'),
        'acccurve|curve': L('曲線從左往右慢慢畫出來。'), 'pop|bounce': L('打到非最高判定時，判定字彈出（放大、轉一下）後淡掉。'), 'pop|fade': L('判定字往上飄並淡掉。'),
        'el|big': L('太早 / 太晚時大字出現（字距由寬變窄），0.65 秒淡掉。'), 'el|ms': L('出現 EARLY / LATE 和毫秒數；字在 0.7 秒內淡掉，毫秒數留著變淡。'),
        'tbpm|chart': L('綠線（你的速度）和紅線（譜面速度）從右往左流，8 秒長。'), 'tbpm|num': L('兩個數字平滑變化。'),
        'diff|prev': L('分差數字平滑變化，領先綠色、落後紅色。'), 'diff|first': L('和「對前一名」一樣，對象是第一名；第一名時顯示皇冠。'),
        'fc|tag': L('小標籤；斷 combo 後變成「最大 N x」。'),
        'mods|skin': L('訪客皮膚的 mod 圖示排成一排，不會動。'), 'mods|fan': L('皮膚圖示像扇形一樣疊在一起，不會動。'), 'mods|name': L('圖示加上 mod 全名，一行一個。'), 'mods|color': L('照 lazer 的分類上色（簡單綠、困難紅、自動紫、轉換藍）的膠囊加全名。'), 'mods|text': L('只有縮寫的小膠囊。'),
        'time|big': L('倒數到 0.01 秒，一直在跑。'), 'time|ring': L('圓圈慢慢填滿，中間是剩餘時間。'), 'time|all': L('剩餘時間＋整首歌的難度曲線（走過的部分上色，休息段是淡色帶）；休息時中間出現黃色的「休息 N」倒數並輕輕跳動。'),
        'text|card': L('卡片裡的文字。'), 'text|plain': L('只有文字，有陰影。'), 'text|outline': L('描邊字（沒選顏色時描主題色）。'), 'text|neon': L('霓虹燈般的多層光暈。'), 'text|banner': L('兩端漸淡的主題色橫幅。'),
        'spec|bars': L('48 根長條跟著音樂跳；kiai 時發光。'), 'spec|ring': L('一圈長條往外跳；中間的圓跟拍子微微變大。'), 'spec|mirror': L('長條從中線往上下對稱伸長。'),
        'spec|led': L('像音響的 LED 格子，最上面兩格紅、再下面黃；白色小格是最高點，慢慢往下掉。'), 'spec|curve': L('平滑的曲線加漸層填色，跟著音樂起伏。'), 'spec|cover': L('譜面封面在中間，外圍一圈長條跟著音樂跳。'),
        'vinyl|disc': L('唱片用固定速度一直轉（不受譜面速度影響）。右邊是歌名、歌手和時間。'), 'vinyl|only': L('只有唱片，一樣用固定速度轉。'),
        'brk|ring': L('休息時出現，圓圈和秒數一起倒數，結束前 0.2 秒淡出。'), 'brk|bar': L('休息時出現的卡片：秒數倒數，下面是整首歌的難度曲線，目前這段休息會亮起來，讓你看到接下來有多難。'),
        'prog|bar': L('進度條慢慢變長；miss（紅）、100（黃）、50（橘）在發生時加上去。'), 'prog|card': L('卡片：上面是難度曲線（走過的部分上色），下面是進度條和標記，再加時間和 miss / 失誤次數。'), 'prog|curve': L('沒有卡片，大一點的難度曲線；miss 是整條紅線，100 / 50 是下半段的短線。'),
        'cgraph|area': L('combo 曲線從左往右畫；斷 combo 的地方有紅線。'), 'scatter|dots': L('每次點擊加一個點（最近 300 下，越舊越淡）；十字是平均位置；下面是平均離圓心多遠。'),
        'minifield|field': L('物件依時間淡入，游標拖著一小段軌跡（catch：水果落下，主題色的接盤左右移動）。'),
        'sect|gauge': L('指針平滑轉動；文字依難度變色（輕鬆 / 普通 / 密集 / 困難 / 爆發）。'), 'sect|bar': L('長條平滑伸縮並變色。'),
        'next|card': L('判定一變就更新；已經不可能時文字變紅並說原因。'), 'slider|bars': L('三條長條即時更新；99% 以上綠、95% 以上黃、更低紅。'),
        'cursor|chart': L('速度數字平滑變化；折線是最近 5 秒的速度；總距離一直增加。'), 'cursor|num': L('同上，沒有折線。'), 'info|card': L('不會動。'), 'info|line': L('不會動。'),
        'mcols|bars': L('每一軌的色條比例即時更新；準確率依高低變色。'), 'mtime|lines': L('每打一下，那一軌出現一條細線，3 秒內淡掉。'), 'acc|slots': L('目前的準確率，和剩下全部打最好／全部 miss 時最後會是多少。'), 'keys|lane': L('每一鍵一格排成一排，按下時變亮、次數增加（mania 可以放在軌道下面）。'), 'tkat|card': L('數字即時更新。'), 'cfruit|bars': L('長條即時更新。'), 'cfruit|rings': L('圓圈即時填滿。'),
    };
    const MODE_TAG = { 0: 'std', 1: 'taiko', 2: 'catch', 3: 'mania' };
    // extra cards in the catalogue that show a part's settings
    const CAT_EXTRA = {
        map: [{ style: 'card', label: L('卡片＋難度曲線（曲線改綠色的示範）'), it: { cc: '#4ade80' }, md: L('曲線顏色是訪客自己選的。') }],
        prog: [{ style: 'curve', label: L('難度曲線＋標記（曲線改藍色的示範）'), it: { cc: '#60a5fa' }, md: L('曲線顏色是訪客自己選的。') }],
        text: [{ style: 'plain', label: L('字型、顏色示範'), it: { tfont: 'comfortaa', tcol: '#fde68a', tsize: 1.8, text: 'Nice play!' }, md: L('Comfortaa 字型＋黃色＋大一點（中文字會用系統字型顯示）。') },
            ...[['beat', L('跟拍子放大縮小。')], ['glow', L('光暈慢慢變強變弱。')], ['rainbow', L('顏色一直在彩虹色之間變。')], ['float', L('整行上下慢慢漂。')], ['wave', L('每個字輪流上下跳，像波浪。')], ['type', L('一個字一個字打出來，打完停一下再重來。')], ['scroll', L('從右往左捲動的跑馬燈。')], ['kiai', L('平常不動，kiai 時跟拍子跳動、搖晃。')]]
                .map(([fx, md]) => ({ style: 'plain', label: L('效果：{0}', TFX.find((x) => x[0] === fx)[1]), it: { tfx: fx, tsize: 1.6, text: fx === 'scroll' ? L('感謝收看！記得按讚訂閱～') : L('加油！') }, md }))],
    };
    const CAT_BASE = { score: { pp: true } };
    let catOpen = false;
    const catEl = document.createElement('div'); catEl.id = 'cat'; es.appendChild(catEl);
    function openCatalog(on) {
        catOpen = on; catEl.hidden = !on; thumbs = thumbs.filter((t) => t.side !== 'cat'); mirrorVars();
        if (!on) { catEl.innerHTML = ''; return; }
        let n = 0;
        const sections = CATS.map(([c, cl]) => {
            const ps = PARTS.filter((p) => catOf(p) === c); if (!ps.length) return '';
            return `<h2>${ICON[c]} ${cl}</h2><div class="pg">` + ps.map((p) => { n++; const here = inMode(p);
                const ex = CAT_EXTRA[p.id] || [];
                return `<section style="--n:${Math.min(p.styles.length + ex.length, 5)}"><div class="ph"><b class="no">${n}</b><h3>${esc(p.name)}</h3>${p.modes ? `<span class="mt">${L('只有 {0}', p.modes.map((m) => MODE_TAG[m]).join(L('、')))}</span>` : `<span class="mt all">${L('所有模式')}</span>`}<p>${esc(PDESC[p.id] || '')}</p></div>
                    <div class="sts">${p.styles.map(([v, l], k) => `<div class="sc"><div class="pv">${here ? `<i data-th="${p.id}|${v}"></i>` : `<div class="na">${L('在 {0} 的重播裡才看得到', p.modes.map((m) => MODE_TAG[m]).join(L('、')))}</div>`}</div>
                        <div class="sn"><b>${n}-${String.fromCharCode(97 + k)}</b> ${esc(l)}</div><div class="md">${esc(MDESC[`${p.id}|${v}`] || '')}</div></div>`).join('')}
                        ${ex.map((x, k) => `<div class="sc"><div class="pv">${here ? `<i data-th="${p.id}|${x.style}" data-ex="${k}"></i>` : ''}</div><div class="sn"><b>${n}-${String.fromCharCode(97 + p.styles.length + k)}</b> ${esc(x.label)}</div><div class="md">${esc(x.md)}</div></div>`).join('')}</div></section>`; }).join('') + '</div>';
        }).join('');
        catEl.innerHTML = `<div class="ch"><b>${L('📋 元件清單')}</b><span>${L('共 {0} 個元件、{1} 種樣式。預覽跟著重播一起動（現在的模式：{2}）。', PARTS.length, PARTS.reduce((a, p) => a + p.styles.length, 0), MODE_NAME)}</span><button id="catx">${L('✕ 關閉')}</button></div>
            <div class="cb"><div class="common"><b>${L('所有元件共通')}</b>${L('：歌曲開始時依序淡入滑進來，結束時依序淡出；休息時間時，兩側的卡片會變淡。')}<br><b>${L('這頁的預覽')}</b>${L('：歌曲會一直循環播放。不常發生的效果（判定跳字、EARLY / LATE、斷 combo 抖動、評級換字、排行榜超車、休息倒數）每隔幾秒會示範一次，實際遊玩時只在真的發生時出現。')}</div>${sections}</div>`;
        catEl.querySelectorAll('[data-th]').forEach((slot) => { const [id, st] = slot.dataset.th.split('|'); const ex = slot.dataset.ex != null ? CAT_EXTRA[id][Number(slot.dataset.ex)].it : {};
            const cell = makeThumb(id, st, 'cat', { thumb: false, demo: true, ...(CAT_BASE[id] || {}), ...ex }); slot.replaceWith(cell); });
        thumbs.filter((t) => t.side === 'cat').forEach((t) => { t.cap = 1; });
        requestAnimationFrame(() => thumbs.forEach(fitThumb));
    }
    catEl.hidden = true;
    catEl.addEventListener('click', (e) => { if (e.target.closest('#catx')) openCatalog(false); });
    for (const ty of ['keydown', 'wheel', 'pointerdown', 'click', 'dblclick']) catEl.addEventListener(ty, (e) => e.stopPropagation());
    let catTick = 0;
    // moments that rarely happen are shown again every few seconds, so each style can be seen moving
    const RNK = ['S', 'A', 'B', 'A'];
    function demoS(th, S) {
        const now = performance.now(), id = th.id;
        if (id === 'pop') { const k = Math.floor(now / 900); const r = k !== th.k ? K3[k % K3.length] : null; th.k = k; return { ...S, jumped: false, newJudg: r ? [{ result: P.ev.find((e) => e.label === r)?.result || r, label: r }] : [] }; }
        if (id === 'el') { const k = Math.floor(now / 1300); if (k !== th.k) { th.k = k; th.o = { t: now, off: (k % 2 ? 1 : -1) * w[300] * 1.7 }; } return { ...S, t: now, recent: th.o ? [th.o] : [] }; }
        if (id === 'mile') return { ...S, jumped: false, combo: 100 * (1 + Math.floor(now / 2600)) };
        if (id === 'fc') return { ...S, jumped: false, broke: now % 4200 > 2800, best: S.best };
        if (id === 'combo') return { ...S, t: now, jumped: false, comboAt: now - (now % 650), breakAt: now - (now % 4000) };
        if (id === 'acc') return { ...S, rank: RNK[Math.floor(now / 2600) % RNK.length] };
        if (id === 'lb') return { ...S, jumped: false, pos: Math.max(0, S.pos - (Math.floor(now / 2600) % 2)) };
        return S;
    }
    function catFrame() {
        if (!catOpen || !lastS) return;
        if (!editing) { const t = clock.now(); if (t >= loopAt || t < loopFrom) { clock.seekTo(loopFrom); const rs = document.getElementById('rp-results'); if (rs) rs.hidden = true; } if (!clock.running()) clock.toggle(); }
        if (++catTick % 2) return;
        const H = innerHeight;
        for (const th of thumbs) { if (th.side !== 'cat') continue; const r = th.cell.getBoundingClientRect(); if (r.bottom < 0 || r.top > H) continue; try { th.up(demoS(th, lastS)); } catch { th.up = () => {}; } }
        if (catTick % 60 === 0) thumbs.forEach((t) => { if (t.side === 'cat') fitThumb(t); });
    }
    // the editor needs a computer screen; a phone gets a note instead
    let toastT = 0;
    // the button sits at the play area's top right, left of the player's ✕ (rp-close); while the replay
    // plays it fades out when the mouse stays still, and comes back when it moves
    const fab = $e('fab');
    let fabAt = '', fabIdleT = 0;
    function placeFab() {
        const r = stage.getBoundingClientRect();
        const close = document.querySelector('.rp-close'), cr = close && close.getBoundingClientRect();
        const right = cr && cr.width ? cr.left - 10 : r.right - 12, top = cr && cr.height ? cr.top + cr.height / 2 : r.top + 22;
        const key = `${Math.round(right)},${Math.round(top)}`; if (key === fabAt) return; fabAt = key;
        fab.style.left = `${right}px`; fab.style.top = `${top}px`; fab.style.translate = '-100% -50%';
    }
    const wakeFab = () => {
        fab.classList.remove('idle'); clearTimeout(fabIdleT);
        fabIdleT = setTimeout(() => { if (clock.running() && !editing) fab.classList.add('idle'); }, 2500);
    };
    if (!VIDEO) {
        addEventListener('pointermove', wakeFab, true);
        wakeFab();
        try { if (!localStorage.getItem('hd-fab-seen')) { fab.classList.add('hello'); localStorage.setItem('hd-fab-seen', '1'); } } catch { /* private window */ }
    }
    $e('fab').addEventListener('click', () => {
        if (innerWidth >= 900 && innerHeight >= 500) { setEditing(true); return; }
        const tt = $e('toast'); tt.textContent = L('編輯版面請在電腦上操作，手機的螢幕太小了。'); tt.hidden = false;
        clearTimeout(toastT); toastT = setTimeout(() => { tt.hidden = true; }, 5000);
    });
    bar.addEventListener('click', (e) => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.id === 'done') setEditing(false);
        else if (b.id === 'undo') doUndo(); else if (b.id === 'redo') doRedo();
        else if (b.id === 'play') document.getElementById('rp-play')?.click();
        else if (b.id === 'catb') openCatalog(true);
    });
    // while editing the song loops like lazer's skin editor: back to the start before the ending and results
    const loopFrom = Math.max(0, t0 - 1500), loopAt = t1 + 250 * rate;
    const span0 = loopFrom, span1 = loopAt;
    bar.addEventListener('input', (e) => { if (e.target.id === 'time') clock.seekTo(span0 + (e.target.value / 1000) * (span1 - span0)); });
    bar.addEventListener('change', (e) => {
        if (e.target.id === 'grid') { ui.grid = Number(e.target.value); saveUi(); }
        if (e.target.id === 'snap') { ui.snap = e.target.checked; saveUi(); }
    });
    left.addEventListener('click', (e) => {
        const b = e.target.closest('button'), ly = e.target.closest('.ly'), ad = e.target.closest('[data-add]');
        if (ad) return addPart(ad.dataset.add);
        if (b && b.dataset.rail) { ui.drawer = ui.drawer === b.dataset.rail ? '' : b.dataset.rail; saveUi(); layoutEd(); drawLeft(); return; }
        if (ly) {
            const it = itemOf(ly.dataset.uid); if (!it) return;
            if (b && b.hasAttribute('data-eye')) { pushUndo(); it.hide = !it.hide; changed(); drawLayers(); return; }
            return select(it.uid);
        }
        if (!b) return;
        if (b.id !== 'ldel') delArm = 0;
        if (b.dataset.preset) {
            pushUndo(); const pre = PRESETS[b.dataset.preset] || {};
            // a themed preset brings its look; any other preset takes the theme (and a theme's font) off again
            if (pre.look) Object.assign(state, pre.look); else { state.theme = 'none'; if (THEME_FONTS.includes(state.font)) state.font = 'sans'; }
            state.items = presetItems(b.dataset.preset); sel = null; applyGlobals(); mirrorVars(); mount(); save(); drawAll(); settleSoon();
        }
        else if (b.dataset.g) { state[b.dataset.g] = b.dataset.v; save(); applyGlobals(); mirrorVars(); drawLeft(); }
        else if (b.id === 'lnew') { store.layouts.push({ name: L('我的版面 {0}', store.layouts.length + 1), ...LOOK(), items: [] }); switchLayout(store.layouts.length - 1); }
        else if (b.id === 'ldup') { const c = JSON.parse(JSON.stringify(state)); c.name = L('{0} 的副本', c.name); c.items.forEach((i) => { i.uid = uidGen(); }); store.layouts.push(c); switchLayout(store.layouts.length - 1); }
        else if (b.id === 'ldel') { if (!delArm) { delArm = 1; drawLeft(); return; } delArm = 0; store.layouts.splice(store.cur, 1); switchLayout(Math.max(0, store.cur - 1)); }
    });
    function switchLayout(i) { store.cur = i; state = store.layouts[i]; undo.length = 0; redo.length = 0; sel = null; save(); applyGlobals(); mirrorVars(); mount(); drawAll(); }
    left.addEventListener('change', (e) => {
        const t = e.target;
        if (t.id === 'lay') switchLayout(Number(t.value));
        else if (t.dataset.gs) { state[t.dataset.gs] = t.value; save(); applyGlobals(); mirrorVars(); }
    });
    left.addEventListener('input', (e) => {
        if (e.target.id === 'q') { ui.q = e.target.value; drawPartList(); return; }
        if (e.target.id === 'lname') { state.name = e.target.value; save(); const o = left.querySelector(`#lay option[value="${store.cur}"]`); if (o) o.textContent = state.name; }
        if (e.target.id === 'cc') { state.custom = e.target.value; save(); applyGlobals(); mirrorVars(); }
    });
    right.addEventListener('click', (e) => {
        const rt = e.target.closest('[data-rt]'); if (rt) { ui.rtab = rt.dataset.rt; saveUi(); drawRight(); return; }
        const ly = e.target.closest('.ly'); if (ly) { const li = itemOf(ly.dataset.uid); if (!li) return; if (e.target.closest('[data-eye]')) { pushUndo(); li.hide = !li.hide; changed(); drawLayers(); return; } return select(li.uid); }
        const it = sel && itemOf(sel); const sc = e.target.closest('[data-style]');
        if (sc && it) { if (it.style !== sc.dataset.style) { pushUndo(); it.style = sc.dataset.style; changed(true); drawRight(); drawLayers(); } return; }
        const b = e.target.closest('button'); if (!b || !it) return;
        if (b.dataset.anc) { pushUndo(); const [ax, ay] = b.dataset.anc.split(',').map(Number); setAnchor(it, ax, ay); save(); syncRight(); return; }
        if (b.dataset.optclear) { pushUndo(); delete it[b.dataset.optclear]; changed(true); drawRight(); return; }
        const a = b.dataset.act; if (!a) return;
        doAct(it, a);
    });
    right.addEventListener('input', (e) => {
        const t = e.target, f = t.dataset.f, it = sel && itemOf(sel);
        if (t.dataset.opt && it) { if (!inputUndo) { pushUndo(); inputUndo = true; } const k = t.dataset.opt; it[k] = t.type === 'checkbox' ? t.checked : t.type === 'range' ? Number(t.value) : t.value;
            if (t.type === 'range') { const lb = t.parentElement.querySelector('b'); if (lb) lb.textContent = Number(t.value).toFixed(1); }
            changed(true); return; }
        if (!f || !it || f === 'style') return;
        if (!inputUndo) { pushUndo(); inputUndo = true; }
        const v = Number(t.value);
        if (f === 'text') it.text = t.value;
        else if (!Number.isFinite(v)) return;
        else if (f === 'x') it.x = v; else if (f === 'y') it.y = v;
        else if (f === 'scale' || f === 'scaleR') it.scale = Math.max(.25, Math.min(4, v / 100));
        else if (f === 'sx' || f === 'sxR') it.sx = Math.max(.2, Math.min(5, v / 100));
        else if (f === 'sy' || f === 'syR') it.sy = Math.max(.2, Math.min(5, v / 100));
        else if (f === 'rot' || f === 'rotR') it.rot = Math.max(-180, Math.min(180, v));
        else if (f === 'opR') it.op = v / 100;
        changed();
    });
    right.addEventListener('change', (e) => {
        inputUndo = false;
        const t = e.target, it = sel && itemOf(sel);
        if (t.dataset.opt) { drawRight(); return; }
        if (t.dataset.f === 'style' && it) { pushUndo(); it.style = t.value; changed(true); drawLayers(); }
    });

    let raf = 0, stopped = false, prevT = null, lastCombo = 0, comboAt = -1e9, breakAt = -1e9, hpShown = 1, lastEi = -1, lastW = 0;
    applyGlobals(); mount(); syncSw.ready = true; requestAnimationFrame(() => requestAnimationFrame(() => { if (!stopped) updateEdges(); }));
    if (freshStore) { if (VIDEO) { settleTaiko(); settleField(); } else settleSoon(); } // a new taiko layout: spread below the drum lane
    root.classList.add('intro');
    requestAnimationFrame(() => requestAnimationFrame(() => { sh.querySelectorAll('.w').forEach((el, i) => { el.style.transitionDelay = `${i * 60}ms`; }); root.classList.remove('intro'); setTimeout(() => sh.querySelectorAll('.w').forEach((el) => { el.style.transitionDelay = ''; }), 1600); }));

    // the selection box, drawn on screen around the part (handles stay the same size at any zoom)
    function drawSel() {
        const m = editing && sel && mOf(sel);
        const show = !!(m && !m.it.hide);
        selbox.hidden = adot.hidden = rline.hidden = qbar.hidden = !show; handles.forEach((h) => { h.hidden = !show; });
        if (!show) { if (!cmenu.hidden && !(editing && mOf(cmenu.dataset.uid))) closeMenu(); return; }
        const r = m.el.getBoundingClientRect();
        Object.assign(selbox.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
        const tg = selbox.firstChild, label = `${partOf(m.it.id).name} · ${Math.round(m.it.scale * 100)}%${(m.it.sx ?? 1) !== 1 || (m.it.sy ?? 1) !== 1 ? ` · ${L('寬 {0}% 高 {1}%', Math.round((m.it.sx ?? 1) * 100), Math.round((m.it.sy ?? 1) * 100))}` : ''}${m.it.rot ? ` · ${m.it.rot}°` : ''}`; if (tg.textContent !== label) tg.textContent = label;
        const mx = (r.left + r.right) / 2, my = (r.top + r.bottom) / 2;
        const pts = { nw: [r.left, r.top], ne: [r.right, r.top], sw: [r.left, r.bottom], se: [r.right, r.bottom], n: [mx, r.top], s: [mx, r.bottom], e: [r.right, my], w: [r.left, my], rot: [mx, r.top - 34] };
        for (const h of handles) { const [x, y] = pts[h.dataset.h]; h.style.left = `${x}px`; h.style.top = `${y}px`; }
        Object.assign(rline.style, { left: `${(r.left + r.right) / 2 - 0.75}px`, top: `${r.top - 28}px`, height: '28px' });
        const [ax, ay] = toScreen(m.it.x, m.it.y); adot.style.left = `${ax}px`; adot.style.top = `${ay}px`;
        qbar.style.left = `${r.right}px`; qbar.style.top = `${r.bottom + 9}px`;
    }
    let lastPlay = '', lastS = null;
    function edFrame(t) {
        if (!editing) { drawSel(); return; }
        if (t >= loopAt && !drag) { clock.seekTo(loopFrom); if (!clock.running()) clock.toggle(); const rs = document.getElementById('rp-results'); if (rs) rs.hidden = true; }
        drawSel();
        edHost.style.setProperty('--p', root.style.getPropertyValue('--p')); edHost.style.setProperty('--k', root.style.getPropertyValue('--k'));
        if (lastS && ++thumbTick % 3 === 0) { const vis = (pn) => pn.getBoundingClientRect(); const lr = vis(left), rr = vis(right);
            for (const th of thumbs) { if (th.side === 'cat') continue; const r = th.cell.getBoundingClientRect(), pr = th.side === 'left' ? lr : rr; if (!r.height || r.bottom < pr.top || r.top > pr.bottom) continue; try { th.up(lastS); } catch { th.up = () => {}; } } }
        if (thumbTick % 45 === 1) thumbs.forEach(fitThumb);
        const ub = es.getElementById('undo'), rb = es.getElementById('redo'); if (ub) ub.disabled = !undo.length; if (rb) rb.disabled = !redo.length;
        const tm = es.getElementById('time'); if (tm && es.activeElement !== tm) tm.value = Math.round(((t - span0) / (span1 - span0)) * 1000);
        const pb = document.getElementById('rp-play'), pl = es.getElementById('play');
        if (pb && pl && pb.textContent !== lastPlay) { lastPlay = pb.textContent; pl.textContent = /▶/.test(lastPlay) ? '▶' : '❚❚'; }
    }

    // ---------- per frame ----------
    function frame() {
        if (stopped) return;
        if (!VIDEO) { raf = requestAnimationFrame(frame); placeFab(); }
        const t = clock.now();
        const dt = prevT == null ? 16 : Math.min(200, Math.abs(t - prevT) || 16);
        const jumped = prevT != null && Math.abs(t - prevT) > 400;
        prevT = t;
        const tp = tpAt(t);
        let pulse = 0, bi = 0, bpm = 0;
        if (tp) { const ph = (t - tp.time) / tp.beatLength; const f = ph - Math.floor(ph); const meter = tp.meter || 4; bi = ((Math.floor(ph) % meter) + meter) % meter; pulse = t >= t0 - 3000 && t <= t1 ? Math.pow(1 - f, 3) : 0; bpm = Math.round((60000 / tp.beatLength) * rate); }
        const kiai = P.kiaiAt(t);
        if (state.pulse === 'kiai' && !kiai) pulse = 0;
        root.style.setProperty('--p', pulse.toFixed(3)); root.style.setProperty('--k', kiai ? '1' : '0');
        root.classList.toggle('brk', (map.breaks || []).some((b) => t > b.start + 500 && t < b.end - 500));
        const out = t >= t1 + 400 * rate;
        if (out !== root.classList.contains('outro')) { sh.querySelectorAll('.w').forEach((el, k, all) => { el.style.transitionDelay = out ? `${(all.length - 1 - k) * 35}ms` : `${k * 50}ms`; }); root.classList.toggle('outro', out); }

        const i = evAt(t), e = i >= 0 ? ev[i] : null;
        const newJudg = []; if (!jumped && i > lastEi) for (let k = lastEi + 1; k <= i; k++) if (ev[k].count) newJudg.push(ev[k]); lastEi = i;
        const counts = e ? e.countsAfter : { 300: 0, 100: 0, 50: 0, MISS: 0 };
        const combo = e ? e.comboAfter : 0, best = e ? e.bestAfter : 0;
        if (combo !== lastCombo) { if (!jumped) { if (combo > lastCombo) comboAt = t; else if (lastCombo >= 10) breakAt = t; } lastCombo = combo; }
        const score = Math.max(0, Math.round(ctx.live ? ctx.live(t) : 0));
        let nOff = 0; { let lo = 0, hi = offs.length; while (lo < hi) { const mm = (lo + hi) >> 1; if (offs[mm].t <= t) lo = mm + 1; else hi = mm; } nOff = lo; }
        const recentAll = []; for (let k = offs.length - 1; k >= 0; k--) { const o = offs[k]; if (o.t > t) continue; if (t - o.t > 8000) break; recentAll.push(o); }
        const recent = recentAll.filter((o) => t - o.t <= 3000).slice(0, 40);
        const l10 = recent.slice(0, 10);
        const down = P.downAt(t);
        const keyCount = {}; for (const k of keyNames) { const a = P.keyPress[k]; let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] <= t) lo = m + 1; else hi = m; } keyCount[k] = lo; }
        const pressWin = []; for (let k = allPress.length - 1; k >= 0 && allPress[k] > t - 10000; k--) if (allPress[k] <= t) pressWin.push(allPress[k]);
        const hp = hpAt(t); hpShown = ease(hpShown, hp, dt, 120, jumped);
        syncSw(); const W = root.clientWidth; const resized = W !== lastW; lastW = W;
        const S = { t, dt, jumped, pulse, pw: { off: 0, weak: .5, normal: 1, strong: 1.8, kiai: 1 }[state.pulse] ?? 1, bi, bpm, kiai: kiai ? 1 : 0, score, acc: e ? e.accAfter * 100 : 100, counts, rank: rankOf(counts, e ? e.accAfter * 100 : 100), raw: e ? (e.raw || e.countsAfter) : RAW0, combo, best,
            broke: counts.MISS > 0 || best > combo + 1, comboAt, breakAt, ur: e && e.urAfter ? e.urAfter : 0, recent, recentAll, avgOff: l10.length ? l10.reduce((a, o) => a + o.off, 0) / l10.length : 0,
            down, keyCount, kps: pressWin.filter((p) => p > t - 1000).length, pressWin, prog: Math.max(0, Math.min(1, (t - t0) / (t1 - t0))), pos: board.filter((x) => x.score > score).length,
            pp: ctx.pp ? ctx.pp(t) : livePp(), fcPp: fcPpAt(t), hp, hpShown, newJudg, resized, sb: i >= 0 ? sbCum[i] : 0, accDelta: i >= 0 ? accDeltaAt[i] : 0, nOff };
        if (S.pp != null) { while (ppHist.length && ppHist[ppHist.length - 1].t > t) ppHist.pop(); if (!ppHist.length || t - ppHist[ppHist.length - 1].t > 150) ppHist.push({ t, pp: S.pp }); }
        lastS = S;
        edFrame(t); catFrame();
        for (const m of mounted) { try { m.up(S); } catch (err) { console.warn('replay hud', m.id, err); m.up = () => {}; } }
        fitKeys();
    }
    if (!VIDEO) frame();

    // ---------- the video copy: CSS motion by the video's time, and a picture of it all ----------
    let vStarted = null; // the video ms the parts came in, then true
    const vAnims = new Map();
    function vStep() {
        const ms = ctx.video.ms();
        // the parts come in one after another at the start, as on the page
        if (vStarted == null) { vStarted = ms; root.classList.remove('intro'); sh.querySelectorAll('.w').forEach((el, i) => { el.style.transitionDelay = `${i * 60}ms`; }); }
        else if (vStarted !== true && ms - vStarted > 1600) { vStarted = true; sh.querySelectorAll('.w').forEach((el) => { el.style.transitionDelay = ''; }); }
        frame();
        // every CSS transition / animation is held still and set to how long it has run in the video
        for (const a of sh.getAnimations()) {
            let born = vAnims.get(a); if (born == null) { born = ms; vAnims.set(a, born); a.pause(); }
            const end = a.effect ? a.effect.getComputedTiming().endTime : 0;
            const ct = (ms - born) * (a.playbackRate || 1);
            if (Number.isFinite(end) && ct >= end) { a.finish(); vAnims.delete(a); } else a.currentTime = ct;
        }
        if (vAnims.size > 400) for (const a of vAnims.keys()) if (a.playState === 'idle' || a.playState === 'finished') vAnims.delete(a);
    }
    // pictures and fonts become data inside the picture (an SVG picture may not load anything)
    const vData = new Map();
    const toData = (u) => {
        if (!u || u.startsWith('data:')) return Promise.resolve(u);
        // avatars through the site's own relay (osu! doesn't let other sites read them)
        const av = /^https:\/\/a\.ppy\.sh\/(\d+)/.exec(u);
        if (!vData.has(u)) vData.set(u, fetch(av ? `/.netlify/functions/osu-avatar?id=${av[1]}` : u).then((r) => (r.ok ? r.blob() : null)).then((b) => (b ? new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = () => res(''); fr.readAsDataURL(b); }) : '')).catch(() => ''));
        return vData.get(u);
    };
    let vFonts = null, vCss = null; // vFonts: a promise, so pictures made side by side wait for the same files (an empty list was kept for the whole video)
    // every picture carries its fonts (an SVG picture can't use the page's); all 14 families made a picture
    // ~1.2 MB and Chrome spent ~150 ms reading each, so only the families the parts use go in (owner 2026-12-12:
    // a 2.5-minute replay took 13 minutes on GitHub)
    const vFams = new Set();
    let vFamN = 0, vUsed = null, vLastKey = null, vLastImg = null;
    async function fontCss() {
        if (vFonts == null) vFonts = (async () => {
            const out = [];
            try {
                const l = document.getElementById('hd-fonts');
                const css = l ? await (await fetch(l.href)).text() : '';
                // the Latin files: the parts' numbers and words (other scripts use the computer's own fonts)
                for (const b of css.split('@font-face').filter((x) => /U\+0000-00FF/.test(x))) {
                    const m = b.match(/url\((.*?)\)/), fam = (b.match(/font-family:\s*['"]?([^'";]+)/) || [])[1];
                    if (m && fam) out.push({ fam: fam.trim().toLowerCase(), css: '@font-face' + b.replace(m[0], `url(${await toData(m[1])})`) });
                }
            } catch { /* the computer's fonts */ }
            return out;
        })();
        const fonts = await vFonts;
        if (vUsed == null) vUsed = fonts.filter((x) => vFams.has(x.fam)).map((x) => x.css).join('');
        return vUsed;
    }
    // the families the parts use now; looked at again every 30 pictures (a part may show up later)
    function noteFamilies(els) {
        if (vFamN++ % 30) return;
        const n = vFams.size;
        for (const e of els) for (const x of getComputedStyle(e).fontFamily.split(',')) vFams.add(x.trim().replace(/^["']|["']$/g, '').toLowerCase());
        if (vFams.size !== n) vUsed = null;
    }
    const KEBAB = (k) => k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
    async function vPicture(W, H) {
        if (vCss == null) vCss = [...sh.querySelectorAll('style')].map((x) => x.textContent).join('\n').replace(/:host\(([^)]*)\)/g, '.hdhost$1').replace(/:host/g, '.hdhost');
        const wrap = document.createElement('div');
        wrap.className = 'hdhost ' + root.className;
        wrap.setAttribute('style', `${root.getAttribute('style')};position:relative;inset:auto;left:0;top:0;width:${W}px;height:${H}px;overflow:hidden`);
        const live = [...sh.children].filter((c) => c.tagName !== 'STYLE');
        for (const c of live) wrap.appendChild(c.cloneNode(true));
        // the same elements in the copy, in the same order
        const src = live.flatMap((c) => [c, ...c.querySelectorAll('*')]), dst = [...wrap.children].flatMap((c) => [c, ...c.querySelectorAll('*')]);
        const idx = new Map(src.map((e, i) => [e, i]));
        noteFamilies(src);
        const fc = await fontCss();
        // what CSS motion is doing right now, written onto the copy (the picture has no motion)
        const moving = new Map();
        for (const a of sh.getAnimations()) {
            const ef = a.effect; if (!ef || !ef.target || ef.pseudoElement) continue;
            const props = moving.get(ef.target) || new Set();
            if (a.transitionProperty) props.add(a.transitionProperty);
            else for (const kf of ef.getKeyframes()) for (const k in kf) if (!['offset', 'computedOffset', 'easing', 'composite'].includes(k)) props.add(KEBAB(k));
            moving.set(ef.target, props);
        }
        for (const [el, props] of moving) {
            const d = dst[idx.get(el)]; if (!d) continue;
            const cs = getComputedStyle(el);
            for (const pr of props) if (pr !== 'all') d.style.setProperty(pr, cs.getPropertyValue(pr), 'important');
        }
        // canvases become pictures
        src.forEach((e, i) => {
            if (e.tagName !== 'CANVAS') return;
            const d = dst[i], im = document.createElement('img');
            im.src = e.width && e.height ? e.toDataURL() : 'data:,';
            im.setAttribute('style', e.getAttribute('style') || ''); im.className = e.className;
            im.style.width = `${e.clientWidth}px`; im.style.height = `${e.clientHeight}px`;
            d.replaceWith(im);
        });
        for (const im of wrap.querySelectorAll('img')) { const u = im.getAttribute('src'); if (u && !u.startsWith('data:')) im.setAttribute('src', (await toData(im.src)) || 'data:,'); }
        for (const el of [wrap, ...wrap.querySelectorAll('[style*="url("]')]) {
            const st = el.getAttribute('style'); let n = st;
            for (const m of st.matchAll(/url\((?:&quot;|["'])?((?:https?:|\/)[^"')&]+)(?:&quot;|["'])?\)/g)) n = n.split(m[1]).join(await toData(new URL(m[1], location.href).href));
            if (n !== st) el.setAttribute('style', n);
        }
        const html = new XMLSerializer().serializeToString(wrap);
        const key = fc.length + '|' + html;
        if (key === vLastKey && vLastImg) return vLastImg; // nothing changed since the last picture
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><foreignObject x="0" y="0" width="${W}" height="${H}"><div xmlns="http://www.w3.org/1999/xhtml" style="width:${W}px;height:${H}px;container-type:inline-size"><style>${fc}\n${vCss}\n*{animation:none!important;transition:none!important}</style>${html.replace(/^<div xmlns="http:\/\/www.w3.org\/1999\/xhtml"/, '<div')}</div></foreignObject></svg>`;
        // a data address: Chrome marks a canvas as unusable for video after drawing this from a blob address
        const img = new Image();
        img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
        await img.decode();
        vLastKey = key; vLastImg = img;
        return img;
    }
    const stopAll = () => { stopped = true; cancelAnimationFrame(raf); root.remove(); edHost.remove(); stage.style.transform = ''; if (!VIDEO) document.documentElement.classList.remove('hd-editing'); const pm = document.getElementById('rp-pause'); if (pm) pm.style.visibility = '';
        removeEventListener('pointermove', onMove, true); removeEventListener('pointermove', wakeFab, true); clearTimeout(fabIdleT); removeEventListener('pointerup', onUp, true); removeEventListener('keydown', onKey, true); removeEventListener('resize', fitStage); };
    function useLook(name) {
        const pre = PRESETS[name]; if (!pre) return false;
        pushUndo();
        Object.assign(state, pre.look || { theme: 'none', font: 'sans', accent: 'bg', base: 'glass' });
        applyGlobals(); mirrorVars(); save(); settleSoon(); return true;
    }
    return { stop: stopAll, catalog: (on = true) => openCatalog(on), step: vStep, picture: vPicture, look: useLook };
    }
})();
