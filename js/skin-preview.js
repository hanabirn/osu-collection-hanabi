/* ===== Skin previews: a skin drawn over a demo replay =====
   For 皮膚廣場's share window (js/skin-screenshots.js): the visitor picks an
   .osk and this draws one 1920×1080 gameplay picture per mode with the
   replay player's own renderers (js/replay/{std,taiko,catch,mania}.js) —
   the skin's circles, notes, cursor, numbers, combo font — over the site
   owner's own replays of four maps (assets/skin-preview/*.osr; the maps'
   .osu files come through netlify/functions/skin-preview-map.js). The .osk
   is read in the browser only. The background is the demo map's own, as in
   the game (through the same function); failing that, the skin's menu-background
   or a plain dark one.

   renderSkinPreviews(file, modes, onStep) → [{ mode, blob, width, height }] */
(function () {
    const W = 1920, H = 1080;
    const MODE_N = { osu: 0, taiko: 1, fruits: 2, mania: 3 };
    const BG_URL = (mode) => (window.SKIN_PREVIEW_BG_URL ? window.SKIN_PREVIEW_BG_URL(mode) : `/.netlify/functions/skin-preview-map?mode=${mode}&bg=1`);
    const MAP_URL = (mode) => (window.SKIN_PREVIEW_MAP_URL ? window.SKIN_PREVIEW_MAP_URL(mode) : `/.netlify/functions/skin-preview-map?mode=${mode}`);
    // the map behind the skin, dimmed well down: the pictures are about the skin
    const dimOf = () => window.SKIN_PREVIEW_DIM ?? 0.85;
    const DRAW = {
        osu: { prep: (m, r) => window.replayStd.prepareStd(m, r), draw: (c, v, p, t) => window.replayStd.drawStd(c, v, p, t), cfg: (s) => s.forStd(), def: () => window.replaySkin.loadDefaultStd() },
        taiko: { prep: (m, r) => window.replayTaiko.prepareTaiko(m, r), draw: (c, v, p, t) => window.replayTaiko.drawTaiko(c, v, p, t), cfg: (s) => s.forTaiko(), def: () => window.replaySkin.loadDefaultTaiko() },
        fruits: { prep: (m, r) => window.replayCatch.prepareCatch(m, r), draw: (c, v, p, t) => window.replayCatch.drawCatch(c, v, p, t), cfg: (s) => s.forCatch(), def: () => window.replaySkin.loadDefaultCatch() },
        mania: { prep: (m, r) => window.replayMania.prepareMania(m, r), draw: (c, v, p, t) => window.replayMania.drawMania(c, v, p, t), cfg: (s, p) => s.forKeys(p.keys), def: null },
    };

    const OWN = { osu: ['hitcircle', 'approachcircle', 'cursor'], taiko: ['taikohitcircle', 'taiko-bar-left'], fruits: ['fruit-apple', 'fruit-catcher-idle', 'fruit-ryuuta'], mania: ['mania-note1', 'mania-key1', 'mania-stage-left'] };

    // the busiest moment in the first minute: most objects on screen at once
    function busiest(mode, prep) {
        const notes = (prep.notes || prep.objs || prep.flat || []).map((o) => o.time).filter(Number.isFinite).sort((a, b) => a - b);
        if (!notes.length) return 0;
        const span = mode === 'osu' || mode === 'fruits' ? (prep.preempt || 900) : mode === 'mania' ? 1100 : 1600;
        const from = notes[0] + 3000, to = Math.min(notes[notes.length - 1] - 500, notes[0] + 60000);
        let best = from, bestN = -1;
        for (let t = from; t <= to; t += 125) {
            let n = 0;
            for (const x of notes) { if (x > t + span) break; if (x >= t - 120) n++; }
            if (n > bestN) { bestN = n; best = t; }
        }
        return best;
    }

    // the combo, bottom left, in the skin's own digits where it has them
    function drawCombo(ctx, cfg, combo) {
        if (!combo) return;
        const digits = cfg && (cfg.comboDigits || (cfg.comboFont && cfg.comboFont.digits));
        const size = H * 0.085, y = H - 22;
        if (digits && digits.every(Boolean)) {
            let x = 24;
            for (const ch of `${combo}`) {
                const g = digits[Number(ch)];
                const k = size / (g.bmp.height * g.s);
                ctx.drawImage(g.bmp, x, y - g.bmp.height * g.s * k, g.bmp.width * g.s * k, g.bmp.height * g.s * k);
                x += g.bmp.width * g.s * k * 0.95;
            }
            return;
        }
        ctx.save();
        ctx.font = `700 ${Math.round(size)}px system-ui, sans-serif`;
        ctx.fillStyle = '#fff'; ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 8;
        ctx.textBaseline = 'bottom';
        ctx.fillText(`${combo}x`, 24, y);
        ctx.restore();
    }

    // the last .osk read, so detecting its modes and then drawing reads it once
    let lastSkin = null;
    async function skinOf(file) {
        if (lastSkin && lastSkin.file === file) return lastSkin.skin;
        const skin = await window.replaySkin.loadSkin(file, file.name.replace(/\.(osk|zip)$/i, ''));
        lastSkin = { file, skin };
        return skin;
    }
    const hasOwn = async (skin, mode) => (await Promise.all(OWN[mode].map((n) => skin.image(n).catch(() => null)))).some(Boolean);

    // which modes the skin dresses itself (the rest would show osu!'s default look)
    async function detectSkinModes(file) {
        const skin = await skinOf(file);
        const out = [];
        for (const m of ['osu', 'taiko', 'fruits', 'mania']) if (await hasOwn(skin, m)) out.push(m);
        return out;
    }

    /* opts.force: draw every mode given, those without the skin's own elements too
       (the visitor chose them; they are listed in out.defaultLook) */
    async function renderSkinPreviews(file, modes, onStep, opts = {}) {
        const F = window.replayFormats;
        const skin = await skinOf(file);
        const own = await skin.image('menu-background').catch(() => null);
        // when the map's own background can't be had: the skin's, or a plain dark one
        // (as a picture, since the renderers paint the view black before drawing it)
        let bg = own ? own.bmp : null;
        if (!bg) {
            const gc = document.createElement('canvas'); gc.width = 480; gc.height = 270;
            const gx = gc.getContext('2d'); const g = gx.createLinearGradient(0, 0, 480, 270);
            g.addColorStop(0, '#221b33'); g.addColorStop(1, '#0d0b14'); gx.fillStyle = g; gx.fillRect(0, 0, 480, 270);
            bg = await createImageBitmap(gc);
        }
        const out = [], skipped = [], defaultLook = [];
        let i = 0;
        for (const mode of modes) {
            if (onStep) onStep(++i, modes.length, mode);
            // a mode's own elements in the skin: without them osu! falls back to its
            // default look, so (unless the visitor chose the mode) it is left out
            if (!(await hasOwn(skin, mode))) {
                if (!opts.force) { skipped.push(mode); continue; }
                defaultLook.push(mode);
            }
            const d = DRAW[mode];
            const [osr, osuText, mapBg] = await Promise.all([
                fetch(`assets/skin-preview/${mode}.osr`).then((r) => { if (!r.ok) throw new Error('replay'); return r.arrayBuffer(); }),
                fetch(MAP_URL(mode)).then((r) => { if (!r.ok) throw new Error('map'); return r.text(); }),
                // the demo map's own background, as in the game
                fetch(BG_URL(mode)).then((r) => (r.ok ? r.blob() : null)).then((b) => (b ? createImageBitmap(b) : null)).catch(() => null),
            ]);
            const replay = F.parseOsr(osr);
            const map = F.parseOsuFile(osuText);
            const prep = d.prep(map, replay);
            if (d.def) prep.defaultSkin = await d.def().catch(() => null);
            const cfg = await d.cfg(skin, prep).catch(() => null);
            const c = document.createElement('canvas');
            c.width = W; c.height = H;
            const ctx = c.getContext('2d');
            const view = {
                w: W, h: H, dpr: 1, bg: mapBg || bg, bgDim: mapBg || own ? dimOf() : 0, skin: cfg,
                judgeScale: 0.6, comboScale: 0.6, cursorScale: 1, errorScale: 1, scroll: 24,
            };
            const t = busiest(mode, prep);
            const st = d.draw(ctx, view, prep, t) || {};
            if (mode === 'osu') drawCombo(ctx, cfg, st.combo || 0);
            // a small mark, as other skin galleries do
            ctx.save();
            ctx.font = '600 22px system-ui, sans-serif'; ctx.fillStyle = 'rgba(255,255,255,0.45)';
            ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
            ctx.fillText(`${skin.name} · osu.hanabirn.xyz`, W - 18, H - 12);
            ctx.restore();
            const blob = await new Promise((res) => c.toBlob(res, 'image/webp', 0.9));
            out.push({ mode, blob, width: W, height: H });
        }
        out.skipped = skipped; // modes the skin has no elements of its own for
        out.defaultLook = defaultLook; // drawn anyway, in osu!'s default look
        // the other screens a skin dresses, as skin galleries show them: results,
        // pause, fail, mod select, a spinner (each only with the skin's own pictures)
        try { out.push(...await renderScreens(skin, bg, own)); } catch (e) { console.error('skin screens failed', e); }
        return out;
    }

    const mark = (ctx, skin) => {
        ctx.save();
        ctx.font = '600 22px system-ui, sans-serif'; ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
        ctx.fillText(`${skin.name} · osu.hanabirn.xyz`, W - 18, H - 12);
        ctx.restore();
    };
    const toBlob = (c) => new Promise((res) => c.toBlob(res, 'image/webp', 0.9));

    async function renderScreens(skin, fallbackBg, own) {
        const F = window.replayFormats;
        const img = (n) => skin.image(n).catch(() => null);
        const [osr, osuText, mapBg] = await Promise.all([
            fetch('assets/skin-preview/osu.osr').then((r) => r.arrayBuffer()),
            fetch(MAP_URL('osu')).then((r) => r.text()),
            fetch(BG_URL('osu')).then((r) => (r.ok ? r.blob() : null)).then((b) => (b ? createImageBitmap(b) : null)).catch(() => null),
        ]);
        const replay = F.parseOsr(osr);
        const map = F.parseOsuFile(osuText);
        const prep = window.replayStd.prepareStd(map, replay);
        prep.defaultSkin = await window.replaySkin.loadDefaultStd().catch(() => null);
        const cfg = await skin.forStd().catch(() => null);
        const bg = mapBg || fallbackBg;
        const bgDim = mapBg || own ? dimOf() : 0;
        const u = H / 768; // osu!stable lays these screens out in 1024×768
        const canvas = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return [c, c.getContext('2d')]; };
        const cover = (ctx, bmp, dim) => {
            const s = Math.max(W / bmp.width, H / bmp.height);
            ctx.drawImage(bmp, (W - bmp.width * s) / 2, (H - bmp.height * s) / 2, bmp.width * s, bmp.height * s);
            if (dim) { ctx.fillStyle = `rgba(0,0,0,${dim})`; ctx.fillRect(0, 0, W, H); }
        };
        // an element at its natural size (stable's scale), centred on (x, y)
        const put = (ctx, im, x, y, k = 1) => { const w = im.bmp.width * im.s * u * k, h = im.bmp.height * im.s * u * k; ctx.drawImage(im.bmp, x - w / 2, y - h / 2, w, h); return h; };
        const play = (ctx, t) => window.replayStd.drawStd(ctx, { w: W, h: H, dpr: 1, bg, bgDim, skin: cfg, judgeScale: 0.6, cursorScale: 1, errorScale: 1 }, prep, t);
        const out = [];

        // results: the ranking screen, the score and rank from the demo play
        if (await img('ranking-panel')) {
            const [c, ctx] = canvas();
            const rec = { 300: replay.n300, 100: replay.n100, 50: replay.n50, MISS: replay.nMiss };
            const n = rec[300] + rec[100] + rec[50] + rec.MISS;
            const acc = n ? (300 * rec[300] + 100 * rec[100] + 50 * rec[50]) / (300 * n) : 1;
            const r3 = n ? rec[300] / n : 1;
            const rank = r3 >= 1 ? 'X' : r3 > 0.9 && rec.MISS === 0 ? 'S' : r3 > 0.8 ? 'A' : r3 > 0.7 ? 'B' : 'C';
            window.replayResults.drawResults(ctx, { w: W, h: H, rankSkin: await skin.forRanking() }, {
                mode: 0, record: rec, replay, rank, acc, bg, lifeBar: [],
                title: `${map.metadata.Artist} - ${map.metadata.Title} [${map.metadata.Version}]`,
                line2: `Beatmap by ${map.metadata.Creator}`, line3: `Played by ${replay.player}`,
            });
            mark(ctx, skin); out.push({ mode: 'results', blob: await toBlob(c), width: W, height: H });
        }

        // pause: the play dimmed under the skin's pause overlay and its three buttons
        const [pCont, pRetry, pBack, pOver] = await Promise.all(['pause-continue', 'pause-retry', 'pause-back', 'pause-overlay'].map(img));
        if (pCont || pRetry || pBack || pOver) {
            const [c, ctx] = canvas();
            play(ctx, busiest('osu', prep));
            if (pOver) cover(ctx, pOver.bmp, 0); else { ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(0, 0, W, H); }
            [[pCont, 0.32], [pRetry, 0.5], [pBack, 0.68]].forEach(([im, y]) => im && put(ctx, im, W / 2, H * y));
            mark(ctx, skin); out.push({ mode: 'pause', blob: await toBlob(c), width: W, height: H });
        }

        // fail: the skin's fail background, retry and back
        const fBg = await img('fail-background');
        if (fBg) {
            const [c, ctx] = canvas();
            play(ctx, busiest('osu', prep));
            cover(ctx, fBg.bmp, 0);
            [[pRetry, 0.5], [pBack, 0.68]].forEach(([im, y]) => im && put(ctx, im, W / 2, H * y));
            mark(ctx, skin); out.push({ mode: 'fail', blob: await toBlob(c), width: W, height: H });
        }

        // mod select: the skin's mod icons in osu!'s three rows
        const ROWS = [
            ['Difficulty Reduction', ['easy', 'nofail', 'halftime']],
            ['Difficulty Increase', ['hardrock', 'suddendeath', 'doubletime', 'hidden', 'flashlight']],
            ['Special', ['relax', 'relax2', 'spunout', 'autoplay', 'scorev2']],
        ];
        const icons = await Promise.all(ROWS.map(([, names]) => Promise.all(names.map((m) => img(`selection-mod-${m}`)))));
        if (icons.flat().filter(Boolean).length >= 4) {
            const [c, ctx] = canvas();
            cover(ctx, bg, 0.78);
            ctx.save();
            ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle';
            ctx.font = `600 ${Math.round(22 * u)}px system-ui, sans-serif`;
            ctx.textAlign = 'center'; ctx.fillText('Mods provide different ways to enjoy gameplay.', W / 2, H * 0.14);
            ctx.font = `700 ${Math.round(26 * u)}px system-ui, sans-serif`; ctx.fillText('Score Multiplier: 1.00x', W / 2, H * 0.22);
            ROWS.forEach(([title, names], r) => {
                const y = H * (0.36 + r * 0.17);
                ctx.textAlign = 'right'; ctx.font = `600 ${Math.round(20 * u)}px system-ui, sans-serif`;
                ctx.fillStyle = ['#7dd87d', '#ff7a7a', '#9db7ff'][r];
                ctx.fillText(title, W * 0.36, y);
                icons[r].forEach((im, k) => im && put(ctx, im, W * 0.42 + k * 110 * u, y, 0.9));
            });
            ctx.restore();
            mark(ctx, skin); out.push({ mode: 'mods', blob: await toBlob(c), width: W, height: H });
        }

        // a spinner, halfway through the demo map's first one
        const sp = (prep.objs || []).find((o) => o.kind === 'spinner');
        if (sp && ((await img('spinner-circle')) || (await img('spinner-top')) || (await img('spinner-background')))) {
            const [c, ctx] = canvas();
            play(ctx, sp.time + (sp.end - sp.time) * 0.5);
            mark(ctx, skin); out.push({ mode: 'spinner', blob: await toBlob(c), width: W, height: H });
        }
        return out;
    }

    window.renderSkinPreviews = renderSkinPreviews;
    window.detectSkinModes = detectSkinModes;
    window.SKIN_PREVIEW_MODES = MODE_N;
})();
