/* The map's background behind every mode's field, with two options the owner took from a visitor's danser
   video (2026-12-12), both off by default so 遊戲畫面 still looks like osu!stable:
   - view.bgBlur (0..1): blurred, drawn through a small canvas (cheap enough per frame, also for a video)
   - view.parallax: the picture drifts a little against the cursor (osu!) or the catcher (catch); nothing to
     follow in taiko and mania. view.par = { x, y } in -1..1, set by the mode's renderer, smoothed here. */
(function () {
    const small = document.createElement('canvas');
    const sx = small.getContext('2d');
    const cache = new WeakMap(); // still pictures: the blurred copy, made once per size and strength
    const PAR = 0.035; // how far it drifts: a share of the screen each way

    function blurred(img, w, h, blur) {
        const key = `${w}x${h}@${blur}`;
        const still = !(img instanceof HTMLVideoElement) && !(typeof VideoFrame !== 'undefined' && img instanceof VideoFrame);
        if (still) { const c = cache.get(img); if (c && c.key === key) return c.cv; }
        const q = 4; // blur a quarter-size copy: the same look for far less work
        const cw = Math.max(1, Math.round(w / q)), ch = Math.max(1, Math.round(h / q));
        const cv = still ? document.createElement('canvas') : small;
        const x = still ? cv.getContext('2d') : sx;
        if (cv.width !== cw) cv.width = cw;
        if (cv.height !== ch) cv.height = ch;
        const px = (blur * h * 0.03) / q;
        const s = Math.max(cw / img.width, ch / img.height) * 1.08; // a little larger, so the blur has no dark edges
        x.filter = `blur(${px.toFixed(2)}px)`;
        x.drawImage(img, (cw - img.width * s) / 2, (ch - img.height * s) / 2, img.width * s, img.height * s);
        x.filter = 'none';
        if (still) cache.set(img, { key, cv });
        return cv;
    }

    window.replayDrawBg = function (ctx, view, w, h, t) {
        const img = view.bg;
        if (!img || !img.width) return;
        const blur = Math.max(0, Math.min(1, Number(view.bgBlur) || 0));
        let src = img, iw = img.width, ih = img.height;
        if (blur > 0.01) { src = blurred(img, w, h, Math.round(blur * 20) / 20); iw = src.width; ih = src.height; }
        let s = Math.max(w / iw, h / ih), dx = 0, dy = 0;
        if (view.parallax && view.par) {
            // follow the target with some lag (danser's and lazer's feel), by replay time so a recording looks the same
            const st = view._parS || (view._parS = { x: 0, y: 0, t: null });
            const dt = st.t == null || !(t >= st.t) || t - st.t > 500 ? Infinity : t - st.t;
            const a = dt === Infinity ? 1 : 1 - Math.exp(-dt / 120);
            st.x += (view.par.x - st.x) * a; st.y += (view.par.y - st.y) * a; st.t = t;
            s *= 1 + PAR * 2;
            dx = -st.x * w * PAR; dy = -st.y * h * PAR;
        }
        ctx.globalAlpha = 1 - view.bgDim;
        ctx.drawImage(src, (w - iw * s) / 2 + dx, (h - ih * s) / 2 + dy, iw * s, ih * s);
        ctx.globalAlpha = 1;
    };
})();
