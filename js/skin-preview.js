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

    async function renderSkinPreviews(file, modes, onStep) {
        const F = window.replayFormats;
        const skin = await window.replaySkin.loadSkin(file, file.name.replace(/\.(osk|zip)$/i, ''));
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
        const out = [], skipped = [];
        let i = 0;
        for (const mode of modes) {
            if (onStep) onStep(++i, modes.length, mode);
            // a mode's own elements in the skin: without them osu! falls back to its
            // default look, so a picture would show the default rather than this skin
            const has = (await Promise.all(OWN[mode].map((n) => skin.image(n).catch(() => null)))).some(Boolean);
            if (!has) { skipped.push(mode); continue; }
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
                w: W, h: H, dpr: 1, bg: mapBg || bg, bgDim: mapBg ? 0.6 : own ? 0.65 : 0, skin: cfg,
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
        return out;
    }

    window.renderSkinPreviews = renderSkinPreviews;
    window.SKIN_PREVIEW_MODES = MODE_N;
})();
