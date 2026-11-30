/* 節奏型分析: what a mania or taiko difficulty is made of, read from its .osu file.
   Used by osu-pp.js (which already has the file for the pp numbers); the same file
   runs in the browser for local previews (it sets window.osuPatterns there).

   analyzePatterns(osuText) → null (other modes) or
     { mode: 'mania' | 'taiko', keys, total,
       shares: { kind: fraction of the notes },   // sums to 1
       timeline: [kind | null, …] }               // BUCKETS slices of the song, the main kind in each

   mania kinds — each row of notes (notes at the same moment) is one of:
     ln          a row with a long note
     jack        a column hit again from the row before, 1/4 apart or closer (or within 120 ms)
     stream      a single note, 1/4 or closer after the last row
     jumpstream  two notes, 1/4 or closer
     handstream  three or more notes, 1/4 or closer
     chordjack   two or more notes repeating a column of the row before, 1/2 apart or closer
     chord       two or more notes, further apart
     single      a single note, further apart
   taiko kinds — each note is one of:
     burst       1/6 or faster after the last note
     alt         1/4 after the last note, the other colour (don ↔ kat)
     mono        1/4 after the last note, the same colour
     roll        drumrolls and dendens (counted as 1/4 notes over their length)
     single      further apart */
(function (root) {
    const BUCKETS = 60;

    function sections(text) {
        const out = {};
        let cur = null;
        for (const raw of String(text).split(/\r?\n/)) {
            const line = raw.trim();
            const m = /^\[(\w+)\]$/.exec(line);
            if (m) { cur = out[m[1]] = []; continue; }
            if (cur && line && !line.startsWith('//')) cur.push(line);
        }
        return out;
    }
    const kv = (lines, key) => {
        for (const l of lines || []) { const i = l.indexOf(':'); if (i > 0 && l.slice(0, i).trim() === key) return l.slice(i + 1).trim(); }
        return null;
    };

    // the beat length (ms) at any time, from the uninherited timing points
    function beatAt(points) {
        const red = points.filter((p) => p.red).sort((a, b) => a.t - b.t);
        if (!red.length) return () => 500;
        return (t) => { let b = red[0].len; for (const p of red) { if (p.t > t + 1) break; b = p.len; } return b; };
    }

    function analyzePatterns(text) {
        const s = sections(text);
        const mode = Number(kv(s.General, 'Mode')) || 0;
        if (mode !== 1 && mode !== 3) return null;
        const points = (s.TimingPoints || []).map((l) => { const p = l.split(','); return { t: Number(p[0]), len: Number(p[1]), red: p[6] === undefined ? true : p[6] === '1' }; })
            .filter((p) => Number.isFinite(p.t) && p.len > 0 && p.red);
        const beat = beatAt(points);
        const objs = (s.HitObjects || []).map((l) => l.split(',')).filter((p) => p.length >= 5).map((p) => ({ x: Number(p[0]), t: Number(p[2]), type: Number(p[3]), hs: Number(p[4]), p }))
            .filter((o) => Number.isFinite(o.t)).sort((a, b) => a.t - b.t);
        if (!objs.length) return null;
        const start = objs[0].t, end = Math.max(objs[objs.length - 1].t, start + 1);
        const counts = {};
        const buckets = Array.from({ length: BUCKETS }, () => ({}));
        const add = (kind, t, n = 1) => {
            counts[kind] = (counts[kind] || 0) + n;
            const b = buckets[Math.min(BUCKETS - 1, Math.floor(((t - start) / (end - start)) * BUCKETS))];
            b[kind] = (b[kind] || 0) + n;
        };
        let keys = null;

        if (mode === 3) {
            keys = Math.max(1, Math.round(Number(kv(s.Difficulty, 'CircleSize')) || 4));
            // rows: notes within 2 ms of each other
            const rows = [];
            for (const o of objs) {
                const col = Math.min(keys - 1, Math.max(0, Math.floor((o.x * keys) / 512)));
                const ln = (o.type & 128) !== 0;
                const last = rows[rows.length - 1];
                if (last && o.t - last.t <= 2) { last.cols.add(col); last.ln = last.ln || ln; } else rows.push({ t: o.t, cols: new Set([col]), ln });
            }
            rows.forEach((r, i) => {
                const prev = rows[i - 1];
                const b = beat(r.t);
                const gap = prev ? r.t - prev.t : Infinity;
                const n = r.cols.size;
                let kind;
                if (r.ln) kind = 'ln';
                else if (prev && (gap <= b * 0.3 || gap <= 120) && [...r.cols].some((c) => prev.cols.has(c))) kind = 'jack';
                else if (gap <= b * 0.34) kind = n === 1 ? 'stream' : n === 2 ? 'jumpstream' : 'handstream';
                else if (n >= 2 && prev && gap <= b * 0.55 && [...r.cols].some((c) => prev.cols.has(c))) kind = 'chordjack';
                else kind = n >= 2 ? 'chord' : 'single';
                add(kind, r.t, n);
            });
        } else {
            let prev = null;
            for (const o of objs) {
                const b = beat(o.t);
                if (o.type & 2 || o.type & 8) {
                    // a drumroll (length from its pixel length) or a denden (end time)
                    let len = 0;
                    if (o.type & 8) len = Number(o.p[5]) - o.t;
                    else {
                        const sv = Number(kv(s.Difficulty, 'SliderMultiplier')) || 1.4;
                        len = ((Number(o.p[7]) || 0) * (Number(o.p[6]) || 1)) / (sv * 100) * b;
                    }
                    add('roll', o.t, Math.max(1, Math.round(len / (b / 4))));
                    prev = null;
                    continue;
                }
                const kat = (o.hs & 10) !== 0; // whistle or clap
                const gap = prev ? o.t - prev.t : Infinity;
                let kind;
                if (gap <= b * 0.19) kind = 'burst';
                else if (gap <= b * 0.27) kind = prev.kat !== kat ? 'alt' : 'mono';
                else kind = 'single';
                add(kind, o.t);
                prev = { t: o.t, kat };
            }
        }
        const total = Object.values(counts).reduce((a, b) => a + b, 0) || 1;
        const shares = Object.fromEntries(Object.entries(counts).map(([k, v]) => [k, v / total]));
        // each slice: its main kind (the sparse "single" only where nothing else is)
        const timeline = buckets.map((b) => {
            const e = Object.entries(b).filter(([k]) => k !== 'single').sort((x, y) => y[1] - x[1]);
            return e.length ? e[0][0] : (b.single ? 'single' : null);
        });
        return { mode: mode === 3 ? 'mania' : 'taiko', keys, total, shares, timeline, length: (end - start) / 1000 };
    }

    if (typeof module !== 'undefined' && module.exports) module.exports = { analyzePatterns };
    else root.osuPatterns = { analyzePatterns };
})(typeof window !== 'undefined' ? window : globalThis);
