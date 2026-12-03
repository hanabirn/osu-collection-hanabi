/* ===== Replay player: the hit error meter (UR bar) =====
   drawn as osu!stable draws it while watching (measured from stable's own
   footage), in stable's 768-tall screen pixels (u = h / 768):
   - a dark strip 28 tall standing on the bottom edge, as wide as the widest
     window, one pixel per millisecond each side; the windows as colour bands
     6 tall across its middle (11 to 17 above the edge);
   - a tick per hit, 2 wide, the strip's full height, in its judgement's colour,
     glowing where many pile up and fading out over ten seconds;
   - a white middle line, and a white arrow at the strip's top at the running
     average of the errors, gliding to each new value.
   replayHitMeter.draw(ctx, { cx, h, t, size, windows: [{ ms, colour }] (widest first),
     hits: [{ t, off, colour }] in time order }) */
(function () {
    const LIFE = 10000; // ms a tick stays
    const GLIDE = 800; // ms the arrow takes to reach a new average
    const emaCache = new WeakMap();
    // the running average after each hit (each new error weighs a tenth)
    function averages(hits) {
        let out = emaCache.get(hits);
        if (out) return out;
        out = new Float64Array(hits.length);
        let avg = 0;
        hits.forEach((e, i) => { avg = i ? avg * 0.9 + e.off * 0.1 : e.off; out[i] = avg; });
        emaCache.set(hits, out);
        return out;
    }
    function lastBefore(hits, t) {
        let lo = 0, hi = hits.length - 1, ans = -1;
        while (lo <= hi) { const mid = (lo + hi) >> 1; if (hits[mid].t <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1; }
        return ans;
    }
    function draw(ctx, { cx, h, t, size = 1, windows, hits }) {
        if (!windows || !windows.length) return;
        const u = (h / 768) * size;
        const half = windows[0].ms * u;
        const bottom = h, boxH = 28 * u, top = bottom - boxH, mid = bottom - 14 * u;
        ctx.save();
        ctx.globalAlpha = 0.8;
        ctx.fillStyle = '#000';
        ctx.fillRect(cx - half, top, half * 2, boxH);
        ctx.globalAlpha = 1;
        for (const wnd of windows) { ctx.fillStyle = wnd.colour; ctx.fillRect(cx - wnd.ms * u, mid - 3 * u, wnd.ms * 2 * u, 6 * u); }
        // the middle
        ctx.globalAlpha = 0.9; ctx.fillStyle = '#fff';
        ctx.fillRect(cx - u, top, 2 * u, boxH);
        const upto = hits && hits.length ? lastBefore(hits, t) : -1;
        if (upto >= 0) {
            ctx.globalCompositeOperation = 'lighter';
            for (let j = upto; j >= 0; j--) {
                const e = hits[j];
                const age = t - e.t;
                if (age >= LIFE) break;
                ctx.globalAlpha = 0.55 * (1 - age / LIFE);
                ctx.fillStyle = e.colour;
                const x = cx + Math.max(-half, Math.min(half, e.off * u));
                ctx.fillRect(x - u, top, 2 * u, boxH);
            }
            ctx.globalCompositeOperation = 'source-over';
            // the arrow glides from the average before the last hit to the one after it
            const avg = averages(hits);
            const prev = upto > 0 ? avg[upto - 1] : avg[upto];
            const q = Math.min(1, (t - hits[upto].t) / GLIDE);
            const a = prev + (avg[upto] - prev) * (1 - Math.pow(1 - q, 3));
            const ax = cx + Math.max(-half, Math.min(half, a * u));
            ctx.globalAlpha = 1; ctx.fillStyle = '#fff';
            ctx.beginPath(); ctx.moveTo(ax, top + 7 * u); ctx.lineTo(ax - 7.5 * u, top); ctx.lineTo(ax + 7.5 * u, top); ctx.closePath(); ctx.fill();
        }
        ctx.restore();
    }
    /* osu!catch has no timing to show, so stable draws its colour meter instead
       (measured from the user's footage, in 768-tall screen pixels): 26 slots, each a
       21.8-wide square 23.68 apart, standing on the bottom edge, centred; each catch
       fills the next slot in its judgement's colour, wrapping round to the left end;
       every newer catch dims the older ones a step, linearly (gone after 11: fitted to
       about 2,000 box readings from the user's footage, -18 of 234 brightness per catch);
       the newest is at full strength.
       hits: [{ t, colour: [r, g, b] }] in time order */
    const SLOTS = 26, PITCH = 23.68, BOX = 21.8, STEPS = 11;
    function drawColour(ctx, { cx, h, t, size = 1, hits }) {
        if (!hits || !hits.length) return;
        const upto = lastBefore(hits, t);
        if (upto < 0) return;
        const u = (h / 768) * size;
        const left = cx - (SLOTS * PITCH - (PITCH - BOX)) / 2 * u;
        ctx.save();
        for (let j = upto; j >= 0 && upto - j < Math.min(SLOTS, STEPS); j--) {
            const f = 1 - (upto - j) / STEPS;
            const [r, g, b] = hits[j].colour;
            ctx.globalAlpha = 1;
            ctx.fillStyle = `rgb(${Math.round(r * f)},${Math.round(g * f)},${Math.round(b * f)})`;
            ctx.fillRect(left + (j % SLOTS) * PITCH * u, h - BOX * u, BOX * u, BOX * u);
        }
        ctx.restore();
    }
    /* a mode's drawer calls queue(): when the player has set view.deferMeter, the
       meter waits for flush() so it lands on top of the skin's HUD (as in stable,
       where the health bar and the stage never cover it); else it is drawn now */
    function queue(ctx, view, args) {
        if (view && view.deferMeter) view.meterQueued = args;
        else (args.kind === 'colour' ? drawColour : draw)(ctx, args);
    }
    function flush(ctx, view) {
        if (view && view.meterQueued) { const a = view.meterQueued; view.meterQueued = null; (a.kind === 'colour' ? drawColour : draw)(ctx, a); }
    }
    window.replayHitMeter = { draw, drawColour, queue, flush };
})();
