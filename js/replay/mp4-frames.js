/* The frames of a map's background video (an .mp4 with H.264), in order, for the
   recorded video (player.js renderVideo): its samples are read straight from the
   file and decoded one after another with WebCodecs, instead of seeking a <video>
   for every frame (that made recording about four times slower).

   replayMp4Frames(arrayBuffer) -> null (not an H.264 mp4) or
     { width, height, duration, frameAt(sec) -> Promise<VideoFrame|null>, close() }
   frameAt must be asked with times that only go forward. The first ask may be anywhere: decoding then starts
   at the key frame before it (a later piece of a split recording, player.js renderVideo). */
(function () {
    const u32 = (d, o) => d.getUint32(o);
    const type = (d, o) => String.fromCharCode(d.getUint8(o), d.getUint8(o + 1), d.getUint8(o + 2), d.getUint8(o + 3));
    // the boxes inside [from, to): [{ type, start (of its content), end }]
    function boxes(d, from, to) {
        const out = [];
        for (let o = from; o + 8 <= to;) {
            let size = u32(d, o), head = 8;
            const t = type(d, o + 4);
            if (size === 1) { size = Number(d.getBigUint64(o + 8)); head = 16; } else if (size === 0) size = to - o;
            if (size < head || o + size > to) break;
            out.push({ type: t, start: o + head, end: o + size });
            o += size;
        }
        return out;
    }
    const child = (d, b, t) => b && boxes(d, b.start, b.end).find((x) => x.type === t);
    const path = (d, b, ...ts) => ts.reduce((x, t) => child(d, x, t), b);

    function parse(buf) {
        const d = new DataView(buf);
        const moov = boxes(d, 0, buf.byteLength).find((b) => b.type === 'moov');
        if (!moov) return null;
        for (const trak of boxes(d, moov.start, moov.end).filter((b) => b.type === 'trak')) {
            const mdia = child(d, trak, 'mdia');
            const hdlr = child(d, mdia, 'hdlr');
            if (!hdlr || type(d, hdlr.start + 8) !== 'vide') continue;
            const mdhd = child(d, mdia, 'mdhd');
            const v1 = d.getUint8(mdhd.start) === 1;
            const scale = u32(d, mdhd.start + (v1 ? 20 : 12));
            const stbl = path(d, mdia, 'minf', 'stbl');
            const stsd = child(d, stbl, 'stsd');
            // the sample description: avc1 / avc3 with its avcC (H.264 only)
            const entry = boxes(d, stsd.start + 8, stsd.end)[0];
            if (!entry || !/^avc[13]$/.test(entry.type)) return null;
            const w = d.getUint16(entry.start + 24), h = d.getUint16(entry.start + 26);
            const avcC = boxes(d, entry.start + 78, entry.end).find((b) => b.type === 'avcC');
            if (!avcC) return null;
            const hex = (n) => n.toString(16).padStart(2, '0');
            const codec = `avc1.${hex(d.getUint8(avcC.start + 1))}${hex(d.getUint8(avcC.start + 2))}${hex(d.getUint8(avcC.start + 3))}`;
            const description = new Uint8Array(buf, avcC.start, avcC.end - avcC.start);
            // sizes
            const stsz = child(d, stbl, 'stsz');
            const fixed = u32(d, stsz.start + 4), n = u32(d, stsz.start + 8);
            const sizes = new Array(n);
            for (let i = 0; i < n; i++) sizes[i] = fixed || u32(d, stsz.start + 12 + i * 4);
            // chunk offsets
            const stco = child(d, stbl, 'stco'), co64 = child(d, stbl, 'co64');
            const chunkOff = [];
            if (stco) for (let i = 0, c = u32(d, stco.start + 4); i < c; i++) chunkOff.push(u32(d, stco.start + 8 + i * 4));
            else if (co64) for (let i = 0, c = u32(d, co64.start + 4); i < c; i++) chunkOff.push(Number(d.getBigUint64(co64.start + 8 + i * 8)));
            // samples per chunk
            const stsc = child(d, stbl, 'stsc');
            const sc = []; for (let i = 0, c = u32(d, stsc.start + 4); i < c; i++) { const o = stsc.start + 8 + i * 12; sc.push([u32(d, o), u32(d, o + 4)]); }
            const offsets = new Array(n);
            for (let ci = 0, s = 0, e = 0; ci < chunkOff.length && s < n; ci++) {
                while (e + 1 < sc.length && sc[e + 1][0] <= ci + 1) e++;
                let o = chunkOff[ci];
                for (let k = 0; k < sc[e][1] && s < n; k++, s++) { offsets[s] = o; o += sizes[s]; }
            }
            // decode times, and the shown times (ctts)
            const stts = child(d, stbl, 'stts');
            const dts = new Array(n);
            for (let i = 0, c = u32(d, stts.start + 4), s = 0, t = 0; i < c; i++) {
                const cnt = u32(d, stts.start + 8 + i * 8), dl = u32(d, stts.start + 12 + i * 8);
                for (let k = 0; k < cnt && s < n; k++, s++) { dts[s] = t; t += dl; }
            }
            const cts = dts.slice();
            const ctts = child(d, stbl, 'ctts');
            if (ctts) {
                const ver = d.getUint8(ctts.start);
                for (let i = 0, c = u32(d, ctts.start + 4), s = 0; i < c; i++) {
                    const cnt = u32(d, ctts.start + 8 + i * 8), off = ver ? d.getInt32(ctts.start + 12 + i * 8) : u32(d, ctts.start + 12 + i * 8);
                    for (let k = 0; k < cnt && s < n; k++, s++) cts[s] = dts[s] + off;
                }
            }
            const stss = child(d, stbl, 'stss');
            const keys = new Set();
            if (stss) for (let i = 0, c = u32(d, stss.start + 4); i < c; i++) keys.add(u32(d, stss.start + 8 + i * 4) - 1);
            const samples = [];
            for (let i = 0; i < n; i++) samples.push({ off: offsets[i], size: sizes[i], ts: Math.round((cts[i] / scale) * 1e6), key: !stss || keys.has(i) });
            const end = samples.reduce((m, x) => Math.max(m, x.ts), 0);
            return { codec, description, w, h, samples, duration: end / 1e6 + 0.04 };
        }
        return null;
    }

    async function replayMp4Frames(buf) {
        if (!window.VideoDecoder) return null;
        let info;
        try { info = parse(buf); } catch { info = null; }
        if (!info || !info.samples.length || !info.samples[0].key) return null;
        const config = { codec: info.codec, description: info.description, codedWidth: info.w, codedHeight: info.h };
        try { if (!(await VideoDecoder.isConfigSupported(config)).supported) return null; } catch { return null; }
        const frames = []; // decoded, in the order they are shown
        let wake = null, failed = null;
        const poke = () => { if (wake) { const w = wake; wake = null; w(); } };
        const dec = new VideoDecoder({
            output: (f) => { frames.push(f); poke(); },
            error: (e) => { failed = e; poke(); },
        });
        dec.addEventListener('dequeue', poke);
        dec.configure(config);
        let next = 0, flushed = false;
        const bytes = new Uint8Array(buf);
        let begun = false;
        async function frameAt(sec) {
            const us = sec * 1e6;
            if (!begun) {
                begun = true;
                for (let k = 0; k < info.samples.length && info.samples[k].ts <= us; k++) if (info.samples[k].key) next = k;
            }
            for (;;) {
                if (failed) return null;
                while (frames.length >= 2 && frames[1].timestamp <= us) frames.shift().close();
                if (frames.length >= 2 || (flushed && frames.length)) return frames[0].timestamp <= us ? frames[0] : null;
                if (next < info.samples.length) {
                    while (next < info.samples.length && dec.decodeQueueSize < 6) {
                        const s = info.samples[next++];
                        dec.decode(new EncodedVideoChunk({ type: s.key ? 'key' : 'delta', timestamp: s.ts, data: bytes.subarray(s.off, s.off + s.size) }));
                    }
                    await new Promise((r) => { wake = r; setTimeout(r, 50); });
                } else if (!flushed) {
                    // at most 3 s: a flush that never answered stopped a whole recording (2026-12-12)
                    try { await Promise.race([dec.flush(), new Promise((r) => setTimeout(r, 3000))]); } catch { /* closed */ }
                    flushed = true;
                } else return null;
            }
        }
        return {
            width: info.w, height: info.h, duration: info.duration, frameAt,
            close() { for (const f of frames) f.close(); frames.length = 0; try { dec.close(); } catch { /* already */ } },
        };
    }
    window.replayMp4Frames = replayMp4Frames;
})();
