/* ===== Replay player: visitor skins (.osk) =====
   An osu! skin is a zip of images + skin.ini. For mania the player needs the
   [Mania] section for the key count (column widths, hit position, image
   names per column) and the images it names, falling back to the standard
   file names (mania-note1, mania-key1D, mania-hit300g, ...). @2x images win
   over plain ones and are drawn at half their pixel size, as in the game.
   The .osk the visitor picks is kept in their browser (IndexedDB) so it
   stays for next time; nothing is uploaded anywhere. */
(function () {
    const DB = 'osu-replay-skin', STORE = 'skin';

    function idb(mode, op) {
        return new Promise((resolve, reject) => {
            const req = indexedDB.open(DB, 1);
            req.onupgradeneeded = () => req.result.createObjectStore(STORE);
            req.onerror = () => reject(req.error);
            req.onsuccess = () => {
                const db = req.result;
                const tx = db.transaction(STORE, mode);
                const r = op(tx.objectStore(STORE));
                tx.oncomplete = () => { db.close(); resolve(r ? r.result : undefined); };
                tx.onerror = tx.onabort = () => { db.close(); reject(tx.error); };
            };
        });
    }

    /* skin.ini -> { general: {}, mania: { [keys]: {} } } (keys of [Mania] kept as written) */
    function parseSkinIni(text) {
        const out = { general: {}, colours: {}, fonts: {}, ctb: {}, mania: {} };
        let sec = '', cur = null;
        for (const raw of text.split(/\r?\n/)) {
            const line = raw.replace(/\/\/.*$/, '').trim();
            if (!line) continue;
            const m = /^\[(\w+)\]$/.exec(line);
            if (m) { sec = m[1].toLowerCase(); cur = sec === 'mania' ? {} : null; continue; }
            const i = line.indexOf(':');
            if (i < 0) continue;
            const k = line.slice(0, i).trim(), v = line.slice(i + 1).trim();
            if (sec === 'mania') {
                cur[k] = v;
                if (k === 'Keys') out.mania[Number(v)] = cur;
            } else if (sec === 'general') out.general[k] = v;
            else if (sec === 'colours') out.colours[k] = v;
            else if (sec === 'fonts') out.fonts[k] = v;
            else if (sec === 'catchthebeat') out.ctb[k] = v;
        }
        return out;
    }

    const list = (v, n, d) => {
        const a = String(v ?? '').split(',').map((x) => Number(x.trim())).filter((x) => Number.isFinite(x));
        return Array.from({ length: n }, (_, i) => (a.length ? a[Math.min(i, a.length - 1)] : d));
    };
    const colour = (v) => {
        if (!v) return null;
        const [r, g, b, a] = v.split(',').map((x) => Number(x.trim()));
        return Number.isFinite(r) ? `rgba(${r},${g},${b},${Number.isFinite(a) ? a / 255 : 1})` : null;
    };

    // a skin's blank (1×1) image: the part is hidden, not replaced by the default
    const BLANK = Object.freeze({ blank: true });

    function skinVersion(v) {
        if (!v) return 1;
        if (/latest/i.test(v)) return 99;
        const n = parseFloat(v);
        return Number.isFinite(n) ? n : 1;
    }

    /* the default image letter for a column: 1/2 alternating in from the
       edges, S for the middle column of an odd key count (4K: 1 2 2 1,
       7K: 1 2 1 S 1 2 1; the osu! wiki's default key layout) */
    function plainType(keys, c) {
        const mid = (keys - 1) / 2;
        if (keys % 2 === 1 && c === mid) return 'S';
        return (c < mid ? c : keys - 1 - c) % 2 === 0 ? '1' : '2';
    }
    /* [Mania] SpecialStyle (1 left, 2 right) for an even key count above 4: that
       outermost lane takes S, and the others are laid out like the key count one
       smaller, its middle lane taking 1 (6K left: S 1 2 1 2 1). With split stages it
       means the outer (1) or inner (2) lanes, seen from the centre between them.
       (stable's rule as its skinning guide describes it; osu!lazer reads but ignores it) */
    function sidedType(n, c, sLeft) {
        if (c === (sLeft ? 0 : n - 1)) return 'S';
        const t = plainType(n - 1, sLeft ? c - 1 : c);
        return t === 'S' ? '1' : t;
    }
    function columnType(keys, c, special = 0, split = false) {
        if (special === 1 || special === 2) {
            if (split) {
                const half = keys / 2, left = c < half;
                return sidedType(half, left ? c : c - half, (special === 1) === left);
            }
            if (keys % 2 === 0 && keys > 4) return sidedType(keys, c, special === 1);
        }
        return plainType(keys, c);
    }
    /* whether the stage is drawn as two (osu! skin.ini [Mania] SplitStages): forced
       when the skin says so, else split from 10 keys up (stable's double stage) */
    function splitStages(keys, m) {
        if (keys < 2 || keys % 2) return false;
        const v = m && m.SplitStages;
        return v != null && String(v).trim() !== '' ? String(v).trim() === '1' : keys > 9;
    }

    async function loadSkin(blob, name) {
        const F = window.replayFormats;
        const zip = await F.readZip(await blob.arrayBuffer());
        // the outermost skin.ini (a zip may carry alternates in subfolders)
        const iniEntry = zip.entries
            .filter((e) => /(^|\/)skin\.ini$/i.test(e.name))
            .sort((p, q) => p.name.split('/').length - q.name.split('/').length)[0];
        const ini = iniEntry ? parseSkinIni(new TextDecoder().decode(await zip.read(iniEntry))) : { general: {}, colours: {}, fonts: {}, mania: {} };
        const base = iniEntry ? iniEntry.name.replace(/skin\.ini$/i, '') : '';
        const index = new Map(zip.entries.map((e) => [e.name.toLowerCase().replace(/\\/g, '/'), e]));
        const cache = new Map();
        // files the skin has but the browser could not decode (even after retries): treated as missing, so
        // osu!'s default is drawn instead of nothing (2026-12-23: a catch video lost every fruit this way on
        // the recorder, the files decoded fine elsewhere). Only a real 1×1 file hides a part.
        const undecodable = new Set();
        // an image file decoded by an <img> element, then made a bitmap (the fallback when createImageBitmap fails)
        async function viaImg(bytes, ext) {
            const url = URL.createObjectURL(new Blob([bytes], { type: ext === '.jpg' ? 'image/jpeg' : 'image/png' }));
            try {
                const img = new Image();
                img.src = url;
                await img.decode();
                return await createImageBitmap(img);
            } finally { URL.revokeObjectURL(url); }
        }
        // "mania/note1" -> ImageBitmap at 1x scale (s = 0.5 for @2x).
        // An element osu! can animate is drawn from its frames (name-0, name-1, ...)
        // whenever the skin has them, even if a still name.png is there too (osu!
        // wiki, Skinning); other elements use name.png, with name-0 as a fallback.
        async function image(path) {
            if (!path) return null;
            const key = path.toLowerCase().replace(/\\/g, '/');
            if (cache.has(key)) return cache.get(key);
            const frameOrder = ANIMATABLE.test(key.split('/').pop()) ? ['-0', ''] : ['', '-0'];
            const p = (async () => {
                // the frame order first: an animation frame at any resolution beats the
                // still image (as stable: mania-hit300g-0.png wins over mania-hit300g@2x.png)
                let found = false;
                for (const frame of frameOrder) {
                    for (const [suffix, s] of [['@2x', 0.5], ['', 1]]) {
                        for (const ext of ['.png', '.jpg']) {
                            const e = index.get(`${base}${key}${frame}${suffix}${ext}`.toLowerCase()) || index.get(`${key}${frame}${suffix}${ext}`);
                            if (!e) continue;
                            found = true;
                            // a decode can fail for a moment (a busy or low-memory machine): try again before giving up,
                            // the last tries through an <img> (the browser's other image decoder, owner 2026-12-24)
                            for (let attempt = 0; attempt < 4; attempt++) {
                                try {
                                    const bytes = await zip.read(e);
                                    const bmp = attempt < 2 ? await createImageBitmap(new Blob([bytes])) : await viaImg(bytes, ext);
                                    if (bmp.width <= 1 && bmp.height <= 1) return null; // a blank placeholder hides the element
                                    return { bmp, s };
                                } catch (err) {
                                    if (attempt === 3) console.warn('[skin] cannot decode', e.name, err && err.message);
                                    else await new Promise((ok) => setTimeout(ok, 50 * (attempt + 1)));
                                }
                            }
                        }
                    }
                }
                if (found) { undecodable.add(key); (window.replaySkinUndecodable = window.replaySkinUndecodable || []).push(key); }
                return null;
            })();
            cache.set(key, p);
            return p;
        }

        // all the frames of an animated element (name-0, name-1, ...); [] when it has none
        async function animation(path) {
            const out = [];
            for (let i = 0; i < 120; i++) {
                const f = await stillImage(`${path}-${i}`);
                if (!f) break;
                out.push(f);
            }
            return out;
        }
        // one exact file (no frame lookup), for animation()
        async function stillImage(path) {
            const key = path.toLowerCase();
            for (const [suffix, s] of [['@2x', 0.5], ['', 1]]) {
                for (const ext of ['.png', '.jpg']) {
                    const e = index.get(`${base}${key}${suffix}${ext}`.toLowerCase()) || index.get(`${key}${suffix}${ext}`);
                    if (!e) continue;
                    try {
                        const bmp = await createImageBitmap(new Blob([await zip.read(e)]));
                        if (bmp.width <= 1 && bmp.height <= 1) return null;
                        return { bmp, s };
                    } catch { /* next */ }
                }
            }
            return null;
        }

        // whether the skin has a file for this element at all (a blank one still counts:
        // it means "draw nothing", not "use the default")
        function exists(path) {
            const key = path.toLowerCase();
            if (undecodable.has(key.replace(/\\/g, '/'))) return false; // unreadable: as if it weren't there
            for (const suffix of ['@2x', '']) for (const frame of ['', '-0']) for (const ext of ['.png', '.jpg']) {
                if (index.has(`${base}${key}${frame}${suffix}${ext}`.toLowerCase()) || index.has(`${key}${frame}${suffix}${ext}`)) return true;
            }
            return false;
        }

        /* everything drawMania needs for a key count, images loaded */
        async function forKeys(keys) {
            const m = ini.mania[keys] || {};
            const cfg = {
                columnWidth: list(m.ColumnWidth, keys, 30),
                columnSpacing: list(m.ColumnSpacing, Math.max(1, keys - 1), 0),
                columnStart: Number(m.ColumnStart ?? 136),
                ownColumnStart: m.ColumnStart != null, // the skin places its stage (else it's centred)
                hitPosition: Number(m.HitPosition ?? 402),
                scorePosition: Number(m.ScorePosition ?? 325),
                comboPosition: Number(m.ComboPosition ?? 111),
                // the combo counter's colour while a long note is held ([Mania] ColourHold)
                colourHold: colour(m.ColourHold) || 'rgba(255,191,51,1)',
                // the lost combo's colour as it bursts out on a break ([Mania] ColourBreak)
                colourBreak: colour(m.ColourBreak) || 'rgba(255,0,0,1)',
                judgementLine: m.JudgementLine !== '0',
                // notes are as tall as they'd be in a column this wide (osu! skin.ini)
                noteHeightWidth: Number(m.WidthForNoteHeightScale) > 0 ? Number(m.WidthForNoteHeightScale) : 0,
                keysUnderNotes: m.KeysUnderNotes === '1',
                // skin version: "latest" counts as new; no Version means 1.0.
                // From 2.5 the long-note body is laid from the top by default
                // instead of stretched, and the tail image is flipped.
                version: skinVersion(ini.general.Version),
                bodyStyle: Array.from({ length: keys }, (_, i) => {
                    const v = m[`NoteBodyStyle${i}`] ?? m.NoteBodyStyle;
                    if (v != null && v !== '') return Number(v);
                    return skinVersion(ini.general.Version) >= 2.5 ? 1 : 0;
                }),
                flipTail: Array.from({ length: keys }, (_, i) => {
                    const v = m[`NoteFlipWhenUpsideDown${i}T`] ?? m.NoteFlipWhenUpsideDownT;
                    return skinVersion(ini.general.Version) >= 2.5 && v !== '0';
                }),
                upsideDown: m.UpsideDown === '1',
                /* upside down, each part turns over with the stage unless the skin says 0 (skin
                   2.5+): KeyFlipWhenUpsideDown / NoteFlipWhenUpsideDown, by column (#), pressed
                   key (#D), long note head (#H) and body (#L) */
                upFlip: (() => {
                    const v25 = skinVersion(ini.general.Version) >= 2.5;
                    const on = (...vals) => !v25 || String(vals.find((x) => x != null && x !== '') ?? '1').trim() !== '0';
                    return {
                        key: Array.from({ length: keys }, (_, i) => on(m[`KeyFlipWhenUpsideDown${i}`], m.KeyFlipWhenUpsideDown)),
                        keyD: Array.from({ length: keys }, (_, i) => on(m[`KeyFlipWhenUpsideDown${i}D`], m[`KeyFlipWhenUpsideDown${i}`], m.KeyFlipWhenUpsideDown)),
                        note: Array.from({ length: keys }, (_, i) => on(m[`NoteFlipWhenUpsideDown${i}`], m.NoteFlipWhenUpsideDown)),
                        head: Array.from({ length: keys }, (_, i) => on(m[`NoteFlipWhenUpsideDown${i}H`], m[`NoteFlipWhenUpsideDown${i}`], m.NoteFlipWhenUpsideDown)),
                        body: Array.from({ length: keys }, (_, i) => on(m[`NoteFlipWhenUpsideDown${i}L`], m[`NoteFlipWhenUpsideDown${i}`], m.NoteFlipWhenUpsideDown)),
                    };
                })(),
                colours: Array.from({ length: keys }, (_, i) => colour(m[`Colour${i + 1}`])),
                notes: [], heads: [], bodies: [], tails: [], keys: [], keysDown: [],
                specialStyle: Number(m.SpecialStyle) || 0,
                split: splitStages(keys, m),
                stageSeparation: Number.isFinite(Number(m.StageSeparation)) && m.StageSeparation !== '' && m.StageSeparation != null ? Number(m.StageSeparation) : 40,
                // a judgement only on the stage it was scored on (else on both)
                separateScore: m.SeparateScore !== '0',
            };
            for (let i = 0; i < keys; i++) {
                const t = columnType(keys, i, cfg.specialStyle, cfg.split);
                const [n, h, l, tl, k, kd] = await Promise.all([
                    image(m[`NoteImage${i}`] || `mania-note${t}`),
                    image(m[`NoteImage${i}H`] || `mania-note${t}H`),
                    image(m[`NoteImage${i}L`] || `mania-note${t}L`),
                    image(m[`NoteImage${i}T`] || `mania-note${t}T`),
                    image(m[`KeyImage${i}`] || `mania-key${t}`),
                    image(m[`KeyImage${i}D`] || `mania-key${t}D`),
                ]);
                cfg.notes.push(n); cfg.heads.push(h || n); cfg.bodies.push(l); cfg.tails.push(tl);
                cfg.keys.push(k); cfg.keysDown.push(kd || k);
            }
            const [stageLeft, stageRight, stageHint, stageBottom] = await Promise.all([
                image(m.StageLeft || 'mania-stage-left'), image(m.StageRight || 'mania-stage-right'),
                image(m.StageHint || 'mania-stage-hint'), image(m.StageBottom || 'mania-stage-bottom'),
            ]);
            Object.assign(cfg, { stageLeft, stageRight, stageHint, stageBottom });
            const hits = {};
            for (const [j, f] of [['MAX', 'Hit300g'], ['300', 'Hit300'], ['200', 'Hit200'], ['100', 'Hit100'], ['50', 'Hit50'], ['MISS', 'Hit0']]) {
                hits[j] = await image(m[f] || `mania-${f.toLowerCase().replace('hit', 'hit')}`);
            }
            cfg.hits = hits;
            // lights, lines and bar lines (osu! skin.ini [Mania]; sizes and timings as
            // osu!lazer's legacy mania skin draws them, its rewrite of stable's)
            const rgbA = (v, d) => {
                const a = String(v ?? d).split(',').map((x) => Number(x.trim()));
                return { rgb: `rgb(${a[0] | 0},${a[1] | 0},${a[2] | 0})`, a: Number.isFinite(a[3]) ? a[3] / 255 : 1 };
            };
            // the skin's own frames; a blank file hides it; no file at all: osu!'s default
            const defM = await loadDefaultMania();
            const frames = async (n, d) => {
                const a = await animation(n); if (a.length) return a;
                const one = await image(n); if (one) return [one];
                return exists(n) ? [] : d;
            };
            const v25 = cfg.version >= 2.5;
            const lnW = list(m.LightingNWidth, keys, 0), llW = list(m.LightingLWidth, keys, 0);
            const fps = Number(m.LightFramePerSecond);
            const [stageLight, lightingN, lightingL] = await Promise.all([
                frames(m.StageLight || 'mania-stage-light', defM.stageLight), frames(m.LightingN || 'lightingN', defM.lightingN), frames(m.LightingL || 'lightingL', defM.lightingL),
            ]);
            Object.assign(cfg, {
                stageLight, lightingN, lightingL,
                lightPosition: Number(m.LightPosition ?? 413),
                lightFps: m.LightFramePerSecond == null || !Number.isFinite(fps) ? 60 : fps > 0 ? fps : 24,
                // the column's key light, default 55,255,255 (osu! wiki)
                lightColours: Array.from({ length: keys }, (_, i) => rgbA(m[`ColourLight${i + 1}`], '55,255,255')),
                // a hit's light as wide as LightingNWidth (else the column) from skin 2.5; at its own size before
                lightingNScale: cfg.columnWidth.map((cw, i) => (v25 ? (lnW[i] || cw) / 30 : 1)),
                lightingLScale: cfg.columnWidth.map((cw, i) => (v25 ? (llW[i] || cw) / 30 : 1)),
                columnLineWidth: list(m.ColumnLineWidth, keys + 1, 2),
                columnLineColour: rgbA(m.ColourColumnLine, '255,255,255,255'),
                barlineHeight: Number(m.BarlineHeight ?? 1.2),
                barlineColour: rgbA(m.ColourBarline, '255,255,255,255'),
                judgementLineColour: rgbA(m.ColourJudgementLine, '255,255,255'),
            });
            // combo number: the skin's combo font (ComboPrefix, default "score")
            const prefix = (ini.fonts && ini.fonts.ComboPrefix) || 'score';
            cfg.comboDigits = await Promise.all(Array.from({ length: 10 }, (_, d) => image(`${prefix}-${d}`)));
            if (cfg.comboDigits.some((d) => !d)) cfg.comboDigits = null;
            cfg.comboOverlap = Number((ini.fonts && ini.fonts.ComboOverlap) || 0);
            // the arrow that falls down the stage before the first note ([Mania] WarningArrow, else
            // mania-warningarrow): the skin's own; a blank file hides it; null = stable's plain one
            const waName = m.WarningArrow || 'mania-warningarrow';
            cfg.warnArrow = (await image(waName)) || (exists(waName) ? BLANK : null);
            return cfg;
        }

        async function comboFont() {
            const prefix = (ini.fonts && ini.fonts.ComboPrefix) || 'score';
            const ds = await Promise.all(Array.from({ length: 10 }, (_, d) => image(`${prefix}-${d}`)));
            return ds.every(Boolean) ? ds : null;
        }

        /* osu!catch: fruit (tinted with the combo colours) and their overlays,
           droplets, bananas, the catcher's idle / fail / kiai looks */
        async function forCatch() {
            const def = await loadDefaultCatch();
            // each image on its own: the skin's if it has it, else osu!'s default; a blank
            // (1×1) file in the skin is BLANK: that part is not drawn at all
            const own = async (n, d) => (await image(n)) || (exists(n) ? BLANK : d || null);
            const pair = async (n, d) => ({ base: await own(n, d && d.base), overlay: await own(`${n}-overlay`, d && d.overlay) });
            const fruits = await Promise.all(['fruit-pear', 'fruit-grapes', 'fruit-apple', 'fruit-orange'].map((n, i) => pair(n, def.fruits[i])));
            // the catcher: fruit-catcher-idle, else the old fruit-ryuuta, else the default
            const idle = await own('fruit-catcher-idle', await own('fruit-ryuuta', def.catcherIdle));
            const combo = [];
            for (let i = 1; i <= 8; i++) { const c = colour(ini.colours[`Combo${i}`]); if (c) combo.push(c); }
            // [CatchTheBeat] HyperDash (the catcher and its trail, default red), HyperDashFruit
            // and HyperDashAfterImage (both default to HyperDash), as osu!lazer reads them
            const rgb3 = (v) => { const a = String(v || '').split(',').map((x) => Number(x.trim())); return a.length >= 3 && a.slice(0, 3).every(Number.isFinite) ? a.slice(0, 3) : null; };
            const hyperDash = rgb3(ini.ctb.HyperDash) || [255, 0, 0];
            const hyperAfter = rgb3(ini.ctb.HyperDashAfterImage) || hyperDash;
            // a fourth number is the alpha, as osu!lazer reads it (0,0,0,0 hides the after-image;
            // the user's catch skin does this, and its footage shows none)
            const alphaOf = (v) => { const a = String(v || '').split(',').map((x) => Number(x.trim())); return a.length >= 4 && Number.isFinite(a[3]) ? Math.max(0, Math.min(1, a[3] / 255)) : 1; };
            const hyperDashA = alphaOf(ini.ctb.HyperDash);
            const hyperAfterA = rgb3(ini.ctb.HyperDashAfterImage) ? alphaOf(ini.ctb.HyperDashAfterImage) : hyperDashA;
            const hfRgb = rgb3(ini.ctb.HyperDashFruit) || (rgb3(ini.ctb.HyperDash) ? hyperDash : null);
            const hf = hfRgb && colour(hfRgb.join(',') + ',230');
            return {
                fruits,
                drop: await pair('fruit-drop', def.drop),
                banana: await pair('fruit-bananas', def.banana),
                catcherIdle: idle,
                catcherFail: await own('fruit-catcher-fail', def.catcherFail || idle),
                catcherKiai: await own('fruit-catcher-kiai', def.catcherKiai || idle),
                combo: combo.length ? combo : def.combo,
                hyperFruit: hf,
                hyperDash,
                hyperAfter,
                hyperDashA,
                hyperAfterA,
                comboDigits: await comboFont(),
                comboOverlap: Number((ini.fonts && ini.fonts.ComboOverlap) || 0),
                // the hit lighting: the skin's, else osu!'s default; a blank file in the skin hides it
                explosion1: (await image('scoreboard-explosion-1')) || (exists('scoreboard-explosion-1') ? null : def.explosion1),
                explosion2: (await image('scoreboard-explosion-2')) || (exists('scoreboard-explosion-2') ? null : def.explosion2),
            };
        }

        /* osu!taiko: every image by name (the skin's, else osu!'s default), the
           mascot's animation frames, the combo font */
        async function forTaiko() {
            const def = await loadDefaultTaiko();
            const img = {};
            for (const n of TAIKO_IMAGES) img[n] = (await image(n)) || def.img[n] || null;
            const frames = async (state) => {
                const out = [];
                for (let i = 0; i < 30; i++) { const f = await image(`pippidon${state}${i}`); if (!f) break; out.push(f); }
                // the skin's own set when it has a first frame at all (a blank one hides the state)
                return out.length || exists(`pippidon${state}0`) ? out : def.mascot[state];
            };
            const mascot = { idle: await frames('idle'), kiai: await frames('kiai'), fail: await frames('fail'), clear: await frames('clear') };
            const own = await comboFont();
            // the swell's count is in the score font (score-0 ...)
            const scPrefix = (ini.fonts && ini.fonts.ScorePrefix) || 'score';
            const sc = await Promise.all(Array.from({ length: 10 }, (_, d) => image(`${scPrefix}-${d}`)));
            const ownScore = sc.every(Boolean);
            return { img, mascot, comboDigits: own || def.comboDigits, comboOverlap: own ? Number((ini.fonts && ini.fonts.ComboOverlap) || 0) : 0,
                swellDigits: ownScore ? sc : def.comboDigits, swellOverlap: ownScore ? Number((ini.fonts && ini.fonts.ScoreOverlap) || 0) : 0 };
        }

        /* the results screen: ranking images, judgement images, the score font */
        async function forRanking() {
            const def = await loadDefaultRanking();
            const out = { scoreOverlap: Number((ini.fonts && ini.fonts.ScoreOverlap) || 0) };
            const prefix = (ini.fonts && ini.fonts.ScorePrefix) || 'score';
            const digits = await Promise.all(SCORE_GLYPHS.map((g) => image(`${prefix}-${g}`)));
            const ownFont = digits.slice(0, 10).every(Boolean);
            SCORE_GLYPHS.forEach((g, i) => { out[`score-${g}`] = (ownFont && digits[i]) || def[`score-${g}`] || null; });
            if (!ownFont) out.scoreOverlap = 0;
            for (const n of RANK_IMAGES) out[n] = (await image(n)) || def[n] || null;
            // the leaderboard's glow: a blank file in the skin hides it
            for (const n of ['scoreboard-explosion-1', 'scoreboard-explosion-2']) if (!(await image(n)) && exists(n)) out[n] = BLANK;
            // the leaderboard's (and std key overlay's) numbers: scoreentry-0 ... 9, -x, -dot,
            // -comma, -percent. Only the skin's own set; without it plain text stands in.
            const entry = await Promise.all(SCORE_GLYPHS.map((g) => image(`scoreentry-${g}`)));
            out.entry = entry.slice(0, 10).every(Boolean) ? Object.fromEntries(SCORE_GLYPHS.map((g, i) => [g, entry[i]])) : null;
            return out;
        }

        /* osu! (standard): circles, sliders, spinners, cursor, judgements and
           the skin.ini settings that change how they look */
        async function forStd() {
            const def = await loadDefaultStd();
            const img = {};
            for (const n of STD_IMAGES) img[n] = (await image(n)) || null;
            // a skin's own circle stands in for its slider start; osu!'s default only when it has neither
            if (!img.sliderstartcircle) { img.sliderstartcircle = img.hitcircle; img.sliderstartcircleoverlay = img.hitcircleoverlay; }
            for (const n of STD_IMAGES) if (!img[n] && def.img[n] && !STD_NO_DEFAULT.has(n) && !exists(n)) img[n] = def.img[n];
            // a blank particle file still makes the new-style judgement (osu!lazer), only without particles
            for (const n of ['particle50', 'particle100', 'particle300']) if (!img[n] && exists(n)) img[n] = BLANK;
            // judgements drawn as an animation (hit100-0, hit100-1, ...): osu! plays the frames
            // at 60 per second and holds the last, without the bounce of a still image
            const hitAnim = {};
            for (const n of ['hit0', 'hit50', 'hit100', 'hit300', 'hit100k', 'hit300k', 'hit300g']) { const fr = await animation(n); if (fr.length > 1) hitAnim[n] = fr; }
            // follow points drawn as an animation (followpoint-0, -1, ...), at AnimationFramerate
            // (default: all the frames in one second), from when each point appears
            const fpFrames = await animation('followpoint');
            const animFps = Number(ini.general.AnimationFramerate) > 0 ? Number(ini.general.AnimationFramerate) : 0;
            /* the slider ball, as osu!lazer's LegacySliderBall: sliderb0, 1, ... (else sliderb),
               a blank file hides it. With the skin's own ball: its own sliderb-nd / -spec if it
               has them, tinted SliderBall (else white), AllowSliderBallTint as it says. Without:
               osu!'s default ball, its nd / spec, (2,170,255), tinted by the combo colour (as
               lazer's DefaultLegacySkin). SliderBallFlip (default 1): mirrored on the way back. */
            const sliderb = [];
            for (let i = 0; i < 10; i++) { const f = await image(`sliderb${i}`); if (!f) break; sliderb.push(f); }
            if (!sliderb.length) { const one = await image('sliderb'); if (one) sliderb.push(one); }
            const ownBall = sliderb.length > 0 || exists('sliderb0') || exists('sliderb');
            const rgbOf = (v) => { const a = String(v || '').split(',').map((x) => Number(x.trim())); return a.length >= 3 && a.slice(0, 3).every(Number.isFinite) ? a.slice(0, 3) : null; };
            const ball = ownBall
                ? { frames: sliderb, nd: await image('sliderb-nd'), spec: await image('sliderb-spec'), colour: rgbOf(ini.colours.SliderBall) || [255, 255, 255], tint: String((ini.general || {}).AllowSliderBallTint || '').trim() === '1' }
                : { frames: def.sliderb, nd: def.ballNd, spec: def.ballSpec, colour: [2, 170, 255], tint: true };
            const prefix = (ini.fonts && ini.fonts.HitCirclePrefix) || 'default';
            const digits = await Promise.all(Array.from({ length: 10 }, (_, d) => image(`${prefix}-${d}`)));
            const combo = [];
            for (let i = 1; i <= 8; i++) { const c = colour(ini.colours[`Combo${i}`]); if (c) combo.push(c); }
            const g = ini.general || {};
            const yes = (v, d) => (v == null ? d : String(v).trim() === '1');
            // the combo font: the skin's score digits (ComboPrefix, else ScorePrefix) and its "x"
            const cPrefix = (ini.fonts && (ini.fonts.ComboPrefix || ini.fonts.ScorePrefix)) || 'score';
            const cGlyphs = await Promise.all([...Array.from({ length: 10 }, (_, d) => image(`${cPrefix}-${d}`)), image(`${cPrefix}-x`)]);
            const ownCombo = cGlyphs.slice(0, 10).every(Boolean);
            const comboFontStd = ownCombo ? { digits: cGlyphs.slice(0, 10), x: cGlyphs[10], overlap: Number((ini.fonts && ini.fonts.ComboOverlap) || 0) } : def.comboFont;
            // the stars the cursor spews in breaks and kiai: only the skin's own star2
            const star2 = await image('star2');
            const sba = String(ini.colours.StarBreakAdditive || '').split(',').map((v) => Number(v.trim()));
            const starBreak = sba.length >= 3 && sba.slice(0, 3).every(Number.isFinite) ? sba.slice(0, 3) : null;
            // the spinner's style, as osu!lazer picks it (OsuLegacySkinTransformer): old (one disc
            // over a background, the metre at the left) when the skin has spinner-background at
            // all (a blank file counts), else the new one; the new one's approach circle only
            // when the spinner-top is the skin's own
            const ownSpinnerOld = exists('spinner-background');
            const spinnerOwnTop = exists('spinner-top');
            const sbg = String(ini.colours.SpinnerBackground || '').split(',').map((v) => Number(v.trim()));
            const spinnerBg = sbg.length >= 3 && sbg.slice(0, 3).every(Number.isFinite) ? sbg.slice(0, 3) : [100, 100, 100];
            // the score font (ScorePrefix, ScoreOverlap): the spinner's rpm and bonus numbers
            const sPrefix = (ini.fonts && ini.fonts.ScorePrefix) || 'score';
            const sGlyphs = await Promise.all(Array.from({ length: 10 }, (_, d) => image(`${sPrefix}-${d}`)));
            const scoreFont = sGlyphs.every(Boolean) ? { digits: sGlyphs, overlap: Number((ini.fonts && ini.fonts.ScoreOverlap) || 0) } : def.comboFont;
            return {
                img,
                sliderb: ball.frames,
                ball,
                ballFlip: yes(g.SliderBallFlip, true),
                digits: digits.every(Boolean) ? digits : def.digits,
                overlap: digits.every(Boolean) ? Number((ini.fonts && ini.fonts.HitCircleOverlap) || -2) : -2,
                combo: combo.length ? combo : def.combo,
                sliderBorder: colour(ini.colours.SliderBorder) || 'rgba(255,255,255,1)',
                sliderTrack: colour(ini.colours.SliderTrackOverride) || null,
                allowBallTint: yes(g.AllowSliderBallTint, false),
                overlayAbove: yes(g.HitCircleOverlayAboveNumber ?? g.HitCircleOverlayAboveNumer, true),
                cursorRotate: yes(g.CursorRotate, true),
                // the trail turns with the cursor (CursorTrailRotate, default on; osu!lazer's LegacyCursorTrail)
                cursorTrailRotate: yes(g.CursorTrailRotate, true),
                version: skinVersion(g.Version),
                cursorExpand: yes(g.CursorExpand, true),
                cursorCentre: yes(g.CursorCentre, true),
                // the input overlay's numbers ([Colours] InputOverlayText, black by default)
                inputOverlayText: colour(ini.colours.InputOverlayText) || 'rgba(0,0,0,1)',
                spinnerOld: ownSpinnerOld,
                spinnerOwnTop,
                spinnerBg,
                spinnerNoBlink: yes(g.SpinnerNoBlink, false),
                spinnerFadePlayfield: yes(g.SpinnerFadePlayfield, false),
                scoreFont,
                comboFont: comboFontStd,
                hitAnim,
                star2,
                starBreak,
                followAnim: fpFrames.length > 1 ? { frames: fpFrames, fps: animFps || fpFrames.length } : null,
            };
        }

        // a sound from the skin (hit sounds): wav, ogg or mp3; null when it has none
        async function sample(n) {
            for (const ext of ['.wav', '.ogg', '.mp3']) {
                const e = index.get(`${base}${n}${ext}`.toLowerCase()) || index.get(`${n}${ext}`);
                if (e) return (await zip.read(e)).slice().buffer; // a copy: stored entries are views into the zip
            }
            return null;
        }

        // image: also for js/skin-preview.js (the skin's own menu-background)
        /* the in-game HUD: the health bar (new style with a marker, or old style
           with the ki icons) and the mod icons; what the skin lacks comes from
           the default */
        async function forHud() {
            const def = await loadDefaultHud();
            const own = {};
            await Promise.all(HUD_IMAGES.map(async (n) => { own[n] = await image(n); }));
            const out = { mods: {} };
            // the bar's parts go together: a skin with its own bar keeps its own style. A blank
            // file counts as its own (osu! then draws nothing: e.g. Motionctb hides the whole bar
            // with 1×1 transparent scorebar-bg / -colour / -ki files)
            const ownBar = ['scorebar-bg', 'scorebar-colour'].some((n) => own[n] || exists(n));
            for (const n of HUD_IMAGES) out[n] = ownBar ? own[n] : def[n] || null;
            // the break's pass / fail sign: the skin's, else the default (a blank file hides it)
            for (const n of ['section-pass', 'section-fail']) out[n] = (await image(n)) || (exists(n) ? null : def[n] || null);
            // the mod icons (selection-mod-*): the skin's own; a blank file hides that icon
            await Promise.all(Object.values(HUD_MOD_FILE).map(async (f) => { out.mods[f] = (await image(`selection-mod-${f}`)) || (exists(`selection-mod-${f}`) ? BLANK : null); }));
            // the skip button: play-skip-0, -1 ... (at AnimationFramerate, else all frames in 1 s) or play-skip
            const skipFrames = await animation('play-skip');
            if (!skipFrames.length) { const still = await image('play-skip'); if (still) skipFrames.push(still); }
            const fps = Number(ini.general.AnimationFramerate) > 0 ? Number(ini.general.AnimationFramerate) : skipFrames.length;
            out.skip = skipFrames.length ? { frames: skipFrames, fps } : null;
            // combo bursts (osu! wiki, Skinning): a set name-0, name-1 ... or one name.png.
            // [] = the skin hides them with a blank file; null = it has none (osu!'s default shows)
            const burstSet = async (n) => {
                const a = await animation(n); if (a.length) return a;
                const one = await image(n); if (one) return [one];
                return exists(n) ? [] : null;
            };
            const std = await burstSet('comboburst');
            out.bursts = {
                std,
                // catch: comboburst-fruits from skin 2.3, comboburst before that (or when it has none)
                fruits: (skinVersion(ini.general.Version) >= 2.3 ? await burstSet('comboburst-fruits') : null) ?? std,
                mania: await burstSet('comboburst-mania'),
            };
            out.burstRandom = String(ini.general.ComboBurstRandom || '').trim() === '1';
            // the break's warning arrows: arrow-warning as it is, else play-warningarrow (red from
            // skin 2.0, white before); a blank file hides them. Only the skin's own.
            const aw = await image('arrow-warning');
            if (aw) out.warnArrow = { img: aw, red: false };
            else if (!exists('arrow-warning')) {
                const pw = await image('play-warningarrow');
                if (pw) out.warnArrow = { img: pw, red: skinVersion(ini.general.Version) > 1 };
            }
            // the countdown before the first object: ready, count3, count2, count1, go.
            // null: the skin has none (osu!'s default stands in); a blank file hides it.
            out.countdown = { version: skinVersion(ini.general.Version), own: {} };
            for (const n of ['ready', 'count3', 'count2', 'count1', 'go']) {
                const img = await image(n);
                out.countdown.own[n] = img || (exists(n) ? 'blank' : null);
            }
            // the combos that play comboburst sounds instead of the milestones (comboburst-N for the Nth)
            out.burstSounds = String(ini.general.CustomComboBurstSounds || '').split(',').map((x) => parseInt(x, 10)).filter((x) => x > 0);
            // mania: which side of the stage ([Mania] ComboBurstStyle: 0 / Left, 1 / Right (default), 2 / Both)
            out.maniaBurstStyle = (keys) => {
                const v = String((ini.mania[keys] || {}).ComboBurstStyle ?? '1').trim().toLowerCase();
                return v === '0' || v === 'left' ? 'left' : v === '2' || v === 'both' ? 'both' : 'right';
            };
            return out;
        }

        return { name: name || ini.general.Name || 'skin', ini, forKeys, forCatch, forTaiko, forRanking, forStd, forHud, sample, image, animation };
    }

    /* osu!stable's default catch images (ppy/osu-resources Skins/Legacy,
       CC BY-NC 4.0, in assets/osu-resources/skin-legacy): what the game
       shows for any catch image a skin doesn't have. */
    const DEFAULT_CATCH_COMBO = ['rgba(255,192,0,1)', 'rgba(0,202,0,1)', 'rgba(18,124,255,1)', 'rgba(242,24,57,1)'];
    let defaultCatchPromise = null;
    function loadDefaultCatch() {
        if (!defaultCatchPromise) {
            const img = async (n) => {
                try {
                    const res = await fetch(`assets/osu-resources/skin-legacy/${n}@2x.png`);
                    if (!res.ok) return null;
                    return { bmp: await createImageBitmap(await res.blob()), s: 0.5 };
                } catch { return null; }
            };
            const pair = async (n) => ({ base: await img(n), overlay: await img(`${n}-overlay`) });
            defaultCatchPromise = (async () => ({
                fruits: await Promise.all(['fruit-pear', 'fruit-grapes', 'fruit-apple', 'fruit-orange'].map(pair)),
                drop: { base: await img('fruit-drop'), overlay: null },
                banana: await pair('fruit-bananas'),
                catcherIdle: await img('fruit-catcher-idle'),
                catcherFail: await img('fruit-catcher-fail'),
                catcherKiai: await img('fruit-catcher-kiai'),
                combo: DEFAULT_CATCH_COMBO,
                hyperFruit: null,
                comboDigits: null,
                comboOverlap: 0,
                explosion1: await img('scoreboard-explosion-1'),
                explosion2: await img('scoreboard-explosion-2'),
            }))();
        }
        return defaultCatchPromise;
    }

    /* osu!stable's default mania lights (same source and licence as above) */
    let defaultManiaPromise = null;
    function loadDefaultMania() {
        if (!defaultManiaPromise) {
            const img = async (n) => {
                try {
                    const res = await fetch(`assets/osu-resources/skin-legacy/${n}@2x.png`);
                    if (!res.ok) return null;
                    return { bmp: await createImageBitmap(await res.blob()), s: 0.5 };
                } catch { return null; }
            };
            const seq = async (n, k) => (await Promise.all(Array.from({ length: k }, (_, i) => img(`${n}-${i}`)))).filter(Boolean);
            defaultManiaPromise = (async () => ({
                stageLight: [await img('mania-stage-light')].filter(Boolean),
                lightingN: [await img('lightingN')].filter(Boolean),
                lightingL: await seq('lightingL', 6),
            }))();
        }
        return defaultManiaPromise;
    }

    /* osu!stable's default taiko images (same source and licence as above) */
    const TAIKO_IMAGES = ['taiko-bar-left', 'taiko-bar-right', 'taiko-bar-right-glow', 'taiko-barline', 'taiko-drum-inner', 'taiko-drum-outer', 'taiko-glow', 'taiko-hit0', 'taiko-hit100', 'taiko-hit300', 'taiko-hit100k', 'taiko-hit300k', 'taiko-roll-end', 'taiko-roll-middle', 'taiko-slider', 'taiko-slider-fail', 'taikobigcircle', 'taikobigcircleoverlay', 'taikohitcircle', 'taikohitcircleoverlay', 'spinner-warning', 'spinner-circle', 'spinner-approachcircle', 'approachcircle'];
    let defaultTaikoPromise = null;
    function loadDefaultTaiko() {
        if (!defaultTaikoPromise) {
            const get = async (n) => {
                for (const [suffix, s] of [['@2x', 0.5], ['', 1]]) {
                    try {
                        const res = await fetch(`assets/osu-resources/skin-legacy/${n}${suffix}.png`);
                        if (res.ok) return { bmp: await createImageBitmap(await res.blob()), s };
                    } catch { /* next */ }
                }
                return null;
            };
            const COUNTS = { idle: 2, kiai: 2, fail: 3, clear: 9 };
            defaultTaikoPromise = (async () => {
                const img = {};
                await Promise.all(TAIKO_IMAGES.map(async (n) => { img[n] = await get(n); }));
                const mascot = {};
                for (const [state, n] of Object.entries(COUNTS)) mascot[state] = (await Promise.all(Array.from({ length: n }, (_, i) => get(`pippidon${state}${i}`)))).filter(Boolean);
                const digits = await Promise.all(Array.from({ length: 10 }, (_, d) => get(`score-${d}`)));
                return { img, mascot, comboDigits: digits.every(Boolean) ? digits : null, comboOverlap: 0, swellDigits: digits.every(Boolean) ? digits : null, swellOverlap: 0 };
            })();
        }
        return defaultTaikoPromise;
    }

    /* One skin per mode (players often use a different skin for each), kept
       under 'mode-{n}'. A skin saved before this (under 'current') still
       serves any mode that has none of its own; resetting a mode stores a
       "none" so it shows the default without touching the other modes. */
    const SCORE_GLYPHS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'x', 'dot', 'percent', 'comma'];
    const RANK_IMAGES = ['ranking-panel', 'ranking-title', 'ranking-accuracy', 'ranking-maxcombo', 'ranking-graph', 'ranking-perfect',
        'ranking-X', 'ranking-XH', 'ranking-S', 'ranking-SH', 'ranking-A', 'ranking-B', 'ranking-C', 'ranking-D',
        'hit0', 'hit50', 'hit100', 'hit300', 'hit300g', 'hit100k', 'mania-hit0', 'mania-hit50', 'mania-hit100', 'mania-hit200', 'mania-hit300', 'mania-hit300g',
        'taiko-hit0', 'taiko-hit100', 'taiko-hit300', 'taiko-hit300g', 'taiko-hit100k', 'fruit-pear', 'fruit-pear-overlay', 'fruit-drop',
        'scoreboard-explosion-1', 'scoreboard-explosion-2'];
    let defaultRankingPromise = null;
    function loadDefaultRanking() {
        if (!defaultRankingPromise) {
            const get = async (n) => {
                for (const [file, s] of [[`${n}@2x`, 0.5], [`${n}-0@2x`, 0.5], [n, 1]]) {
                    try {
                        const res = await fetch(`assets/osu-resources/skin-legacy/${file}.png`);
                        if (res.ok) return { bmp: await createImageBitmap(await res.blob()), s };
                    } catch { /* next */ }
                }
                return null;
            };
            defaultRankingPromise = (async () => {
                const out = { scoreOverlap: 0 };
                await Promise.all([...RANK_IMAGES, ...SCORE_GLYPHS.map((g) => `score-${g}`)].map(async (n) => { out[n] = await get(n); }));
                return out;
            })();
        }
        return defaultRankingPromise;
    }

    const STD_IMAGES = ['hitcircle', 'hitcircleoverlay', 'sliderstartcircle', 'sliderstartcircleoverlay', 'sliderendcircle', 'sliderendcircleoverlay',
        'approachcircle', 'sliderfollowcircle', 'sliderscorepoint', 'reversearrow', 'followpoint', 'cursor', 'cursormiddle', 'cursortrail',
        'hit0', 'hit50', 'hit100', 'hit300', 'spinner-background', 'spinner-circle', 'spinner-approachcircle', 'spinner-metre',
        'spinner-glow', 'spinner-bottom', 'spinner-top', 'spinner-middle', 'spinner-middle2', 'spinner-clear', 'spinner-spin', 'spinner-rpm',
        'inputoverlay-key', 'inputoverlay-background', 'particle50', 'particle100', 'particle300', 'cursor-smoke'];
    // parts that are simply absent when a skin doesn't draw them (no default stands in)
    // (particle50/100/300: only a skin's own turn its judgements into the new style, as osu!lazer)
    const STD_NO_DEFAULT = new Set(['particle50', 'particle100', 'particle300', 'cursor-smoke', 'sliderendcircle', 'sliderendcircleoverlay', 'sliderstartcircle', 'sliderstartcircleoverlay', 'cursormiddle',
        'spinner-background', 'spinner-circle', 'spinner-metre']);
    let defaultStdPromise = null;
    function loadDefaultStd() {
        if (!defaultStdPromise) {
            const get = async (n) => {
                for (const [file, s] of [[`${n}@2x`, 0.5], [`${n}-0@2x`, 0.5], [n, 1]]) {
                    try {
                        const res = await fetch(`assets/osu-resources/skin-legacy/${file}.png`);
                        if (res.ok) return { bmp: await createImageBitmap(await res.blob()), s };
                    } catch { /* next */ }
                }
                return null;
            };
            defaultStdPromise = (async () => {
                const img = {};
                await Promise.all(STD_IMAGES.map(async (n) => { img[n] = await get(n); }));
                const digits = await Promise.all(Array.from({ length: 10 }, (_, d) => get(`default-${d}`)));
                const balls = [];
                for (let i = 0; i < 10; i++) { const f = await get(`sliderb${i}`); if (!f) break; balls.push(f); }
                const ballNd = await get('sliderb-nd'), ballSpec = await get('sliderb-spec');
                const sd = await Promise.all([...Array.from({ length: 10 }, (_, d) => get(`score-${d}`)), get('score-x')]);
                const comboFont = sd.slice(0, 10).every(Boolean) ? { digits: sd.slice(0, 10), x: sd[10], overlap: 0 } : null;
                return { img, comboFont, digits: digits.every(Boolean) ? digits : null, sliderb: balls, ballNd, ballSpec, ball: { frames: balls, nd: ballNd, spec: ballSpec, colour: [2, 170, 255], tint: true }, combo: ['rgba(255,192,0,1)', 'rgba(0,202,0,1)', 'rgba(18,124,255,1)', 'rgba(242,24,57,1)'] };
            })();
        }
        return defaultStdPromise;
    }

    // elements osu! draws as an animation when the skin has name-0, name-1, ... (osu! wiki,
    // Skinning: Interface, osu!, osu!mania, osu!taiko, osu!catch); the -0 frame wins over name.png
    const ANIMATABLE = /^(hit(0|50|100|100k|300|300g|300k)|mania-hit(0|50|100|200|300|300g)|taiko-hit(0|100|100k|300|300k|300g)|mania-note\w*|mania-stage-(bottom|light)|lighting[nl]|followpoint|sliderfollowcircle|scorebar-colour|play-skip|fruit-catcher-(idle|kiai|fail)|fruit-ryuuta|taiko(big|hit)circleoverlay|menu-back)$/;
    const HUD_IMAGES = ['scorebar-bg', 'scorebar-colour', 'scorebar-marker', 'scorebar-ki', 'scorebar-kidanger', 'scorebar-kidanger2'];
    // mod -> the name in selection-mod-*.png
    const HUD_MOD_FILE = { NF: 'nofail', EZ: 'easy', TD: 'touchdevice', HD: 'hidden', HR: 'hardrock', SD: 'suddendeath', DT: 'doubletime', RX: 'relax', HT: 'halftime',
        NC: 'nightcore', FL: 'flashlight', AT: 'autoplay', SO: 'spunout', AP: 'relax2', PF: 'perfect', FI: 'fadein', RD: 'random', CN: 'cinema', TP: 'target',
        V2: 'scorev2', MR: 'mirror', '1K': 'key1', '2K': 'key2', '3K': 'key3', '4K': 'key4', '5K': 'key5', '6K': 'key6', '7K': 'key7', '8K': 'key8', '9K': 'key9', CP: 'keycoop' };
    let defaultHudPromise = null;
    function loadDefaultHud() {
        if (!defaultHudPromise) {
            const get = async (n) => {
                for (const [file, s] of [[`${n}@2x`, 0.5], [n, 1]]) {
                    try {
                        const res = await fetch(`assets/osu-resources/skin-legacy/${file}.png`);
                        if (res.ok) return { bmp: await createImageBitmap(await res.blob()), s };
                    } catch { /* next */ }
                }
                return null;
            };
            defaultHudPromise = (async () => {
                const out = { mods: {} };
                await Promise.all(['scorebar-bg', 'scorebar-colour', 'scorebar-marker', 'section-pass', 'section-fail'].map(async (n) => { out[n] = await get(n); }));
                return out;
            })();
        }
        return defaultHudPromise;
    }

    async function saveSkin(blob, name, mode) { await idb('readwrite', (s) => s.put({ blob, name }, mode == null ? 'current' : `mode-${mode}`)); }
    async function loadSavedSkin(mode) {
        try {
            let v = mode == null ? null : await idb('readonly', (s) => s.get(`mode-${mode}`));
            if (v && v.none) return null;
            if (!v) v = await idb('readonly', (s) => s.get('current'));
            return v && v.blob ? loadSkin(v.blob, v.name) : null;
        } catch { return null; }
    }
    // the mode's skin file as it was saved ({ blob, name }), or null for the default (js/replay/render-sync.js)
    async function savedSkinRaw(mode) {
        try {
            let v = await idb('readonly', (s) => s.get(`mode-${mode}`));
            if (v && v.none) return null;
            if (!v) v = await idb('readonly', (s) => s.get('current'));
            return v && v.blob ? { blob: v.blob, name: v.name || 'skin' } : null;
        } catch { return null; }
    }
    async function clearSkin(mode) {
        try {
            if (mode == null) await idb('readwrite', (s) => s.delete('current'));
            else await idb('readwrite', (s) => s.put({ none: true }, `mode-${mode}`));
        } catch { /* nothing saved */ }
    }

    // a mode's stored entry exactly as it is (undefined when there is none), and putting it back (render-job.js)
    async function entryOf(mode) { try { return await idb('readonly', (s) => s.get(`mode-${mode}`)); } catch { return undefined; } }
    async function restoreEntry(mode, v) { await idb('readwrite', (s) => (v === undefined ? s.delete(`mode-${mode}`) : s.put(v, `mode-${mode}`))); }
    window.replaySkin = { loadSkin, saveSkin, entryOf, restoreEntry, loadSavedSkin, savedSkinRaw, clearSkin, columnType, splitStages, parseSkinIni, loadDefaultCatch, loadDefaultTaiko, loadDefaultRanking, loadDefaultStd, loadDefaultHud, HUD_MOD_FILE };
})();
