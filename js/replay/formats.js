/* ===== Replay player: file formats =====
   parseOsr()     .osr replay  -> header + input frames
   readZip()      .osz (a zip) -> entries, read with the browser's own
                  DecompressionStream('deflate-raw') (no library)
   parseOsuFile() .osu beatmap -> the parts the player needs
   Formats as documented on the osu! wiki (osu!/File formats). */
(function () {
    /* ---------- .osr ---------- */
    function parseOsr(buffer) {
        const bytes = new Uint8Array(buffer);
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        let p = 0;
        const u8 = () => bytes[p++];
        const u16 = () => { const v = view.getUint16(p, true); p += 2; return v; };
        const i32 = () => { const v = view.getInt32(p, true); p += 4; return v; };
        const i64 = () => { const v = view.getBigInt64(p, true); p += 8; return v; };
        const uleb = () => { let r = 0, s = 0, b; do { b = u8(); r |= (b & 0x7f) << s; s += 7; } while (b & 0x80); return r; };
        const str = () => {
            const flag = u8();
            if (flag === 0x00) return '';
            if (flag !== 0x0b) throw new Error('osr: bad string');
            const n = uleb();
            const s = new TextDecoder().decode(bytes.subarray(p, p + n));
            p += n;
            return s;
        };
        const r = {};
        r.mode = u8();
        r.version = i32();
        r.beatmapMd5 = str();
        r.player = str();
        r.replayMd5 = str();
        r.n300 = u16(); r.n100 = u16(); r.n50 = u16();
        r.nGeki = u16(); r.nKatu = u16(); r.nMiss = u16();
        r.score = i32();
        r.maxCombo = u16();
        r.perfect = u8() === 1;
        r.mods = i32() >>> 0;
        r.lifeBar = str();
        // .NET ticks (100 ns since 0001-01-01) -> JS time
        r.playedAt = new Date(Number((i64() - 621355968000000000n) / 10000n));
        const len = i32();
        const compressed = bytes.subarray(p, p + len);
        p += len;
        try { r.scoreId = p + 8 <= bytes.length ? Number(i64()) : 0; } catch { r.scoreId = 0; }
        r.frames = parseFrames(new TextDecoder().decode(window.lzmaDecode(compressed)));
        // osu!lazer's exports carry its own score after that (LZMA JSON): every mod, CL
        // included, and the statistics its accuracy is worked out from
        r.lazer = null;
        try {
            if (r.version >= 30000016 && p + 4 <= bytes.length) {
                const n2 = i32();
                if (n2 > 0 && p + n2 <= bytes.length) r.lazer = JSON.parse(new TextDecoder().decode(window.lzmaDecode(bytes.subarray(p, p + n2))));
            }
        } catch { r.lazer = null; }
        r.lazerAcc = lazerAccuracy(r);
        return r;
    }

    /* "w|x|y|z," — w: ms since the previous frame, x/y: cursor (in mania x
       is the bitmask of held keys), z: keys. A final w = -12345 frame holds
       the RNG seed and isn't input. Times become absolute. */
    /* osu!lazer's accuracy for a score set without CL, where it differs from stable's:
       standard counts slider ticks (30) and slider ends (150) as well as the objects
       (300 / 100 / 50); mania counts a MAX (perfect) as 305 against 300 for a 300.
       null when it doesn't apply (stable, CL, taiko / catch, no lazer data). */
    const LAZER_ACC_WEIGHTS = {
        0: { great: 300, ok: 100, meh: 50, miss: 0, large_tick_hit: 30, small_tick_hit: 10, slider_tail_hit: 150 },
        3: { perfect: 305, great: 300, good: 200, ok: 100, meh: 50, miss: 0 },
    };
    function lazerAccuracy(r) {
        const z = r.lazer;
        const W = LAZER_ACC_WEIGHTS[r.mode];
        if (!z || !W || !z.statistics || !z.maximum_statistics) return null;
        if ((z.mods || []).some((m) => (m && m.acronym) === 'CL')) return null;
        let got = 0, max = 0;
        for (const [k, v] of Object.entries(z.statistics)) if (k in W) got += W[k] * (Number(v) || 0);
        for (const [k, v] of Object.entries(z.maximum_statistics)) if (k in W) max += W[k] * (Number(v) || 0);
        return max > 0 ? got / max : null;
    }

    function parseFrames(text) {
        const frames = [];
        let t = 0;
        for (const part of text.split(',')) {
            if (!part) continue;
            const [w, x, y, z] = part.split('|');
            const dw = Number(w);
            if (dw === -12345) continue;
            t += dw;
            // the game's opening frames (y = -500, x = 256) set up the cursor and
            // aren't input; in mania x = 256 would read as "key 9 held"
            if (Number(y) === -500) continue;
            frames.push({ t, x: Number(x), y: Number(y), keys: Number(z) | 0 });
        }
        return frames;
    }

    /* ---------- zip (.osz / .osk) ---------- */
    async function readZip(buffer) {
        const bytes = new Uint8Array(buffer);
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        let eocd = -1;
        for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65535); i--) {
            if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
        }
        if (eocd < 0) throw new Error('zip: not a zip file');
        const count = view.getUint16(eocd + 10, true);
        let p = view.getUint32(eocd + 16, true);
        const entries = [];
        for (let i = 0; i < count; i++) {
            if (view.getUint32(p, true) !== 0x02014b50) throw new Error('zip: bad directory');
            const flags = view.getUint16(p + 8, true);
            const method = view.getUint16(p + 10, true);
            const compSize = view.getUint32(p + 20, true);
            const nameLen = view.getUint16(p + 28, true);
            const extraLen = view.getUint16(p + 30, true);
            const commentLen = view.getUint16(p + 32, true);
            const localOffset = view.getUint32(p + 42, true);
            const nameBytes = bytes.subarray(p + 46, p + 46 + nameLen);
            const name = new TextDecoder(flags & 0x800 ? 'utf-8' : 'utf-8').decode(nameBytes);
            entries.push({ name, method, compSize, localOffset });
            p += 46 + nameLen + extraLen + commentLen;
        }
        const read = async (entry) => {
            const lp = entry.localOffset;
            const start = lp + 30 + view.getUint16(lp + 26, true) + view.getUint16(lp + 28, true);
            const data = bytes.subarray(start, start + entry.compSize);
            if (entry.method === 0) return data;
            if (entry.method !== 8) throw new Error('zip: unsupported compression');
            const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
            return new Uint8Array(await new Response(stream).arrayBuffer());
        };
        const find = (pred) => entries.find(pred);
        const byName = (n) => {
            const want = String(n || '').toLowerCase().replace(/\\/g, '/');
            return find((e) => e.name.toLowerCase().replace(/\\/g, '/') === want);
        };
        return { entries, read, byName };
    }

    /* ---------- .osu ---------- */
    function parseOsuFile(text) {
        const m = { general: {}, metadata: {}, difficulty: {}, colours: [], background: '', timing: [], objects: [], version: 14 };
        const ver = /osu file format v(d+)/.exec(text.slice(0, 200));
        if (ver) m.version = Number(ver[1]);
        let section = '';
        for (const raw of text.split(/\r?\n/)) {
            const line = raw.trim();
            if (!line || line.startsWith('//')) continue;
            const sec = /^\[(\w+)\]$/.exec(line);
            if (sec) { section = sec[1]; continue; }
            if (section === 'General' || section === 'Metadata' || section === 'Difficulty') {
                const i = line.indexOf(':');
                if (i < 0) continue;
                const k = line.slice(0, i).trim(), v = line.slice(i + 1).trim();
                m[section.toLowerCase()][k] = v;
            } else if (section === 'Events') {
                const f = line.split(',');
                if (!m.background && (f[0] === '0' || f[0] === 'Background') && f[2]) m.background = f[2].replace(/^"|"$/g, '');
                // the background video: "Video,offset,\"file\"" (or "1,..."), offset in ms of song time
                if (!m.video && (f[0] === 'Video' || f[0] === '1') && f[2]) m.video = { offset: Number(f[1]) || 0, file: f[2].replace(/^"|"$/g, '') };
                // breaks: "2,start,end"
                if ((f[0] === '2' || f[0] === 'Break') && f.length >= 3) { const s0 = Number(f[1]), e0 = Number(f[2]); if (e0 > s0) (m.breaks || (m.breaks = [])).push({ start: s0, end: e0 }); }
            } else if (section === 'TimingPoints') {
                const f = line.split(',');
                if (f.length < 2) continue;
                m.timing.push({
                    time: Number(f[0]),
                    beatLength: Number(f[1]),
                    uninherited: f.length > 6 ? f[6] === '1' : true,
                    kiai: f.length > 7 ? (Number(f[7]) & 1) === 1 : false,
                    meter: Number(f[2]) || 4,
                    sampleSet: Number(f[3]) || 0, // 1 normal, 2 soft, 3 drum
                    sampleIndex: Number(f[4]) || 0, // the beatmap's own samples: 0 none, 1 normal-hitclap.wav, 2 normal-hitclap2.wav ...
                    volume: f.length > 5 ? Number(f[5]) : 100,
                    omitBarline: f.length > 7 ? (Number(f[7]) & 8) === 8 : false,
                });
            } else if (section === 'Colours') {
                const i = line.indexOf(':');
                const k = line.slice(0, i).trim();
                if (/^Combo\d+$/.test(k)) m.colours.push(line.slice(i + 1).trim().split(',').map(Number));
            } else if (section === 'HitObjects') {
                const f = line.split(',');
                if (f.length < 4) continue;
                const type = Number(f[3]);
                const o = { x: Number(f[0]), y: Number(f[1]), time: Number(f[2]), type, hitSound: Number(f[4]) | 0, newCombo: !!(type & 4), comboSkip: (type >> 4) & 7 };
                if (type & 128) o.endTime = Number(String(f[5] || '').split(':')[0]); // mania hold
                if (type & 8) o.endTime = Number(f[5]); // spinner
                if (type & 2) {
                    // slider: curve "B|x:y|x:y", slides (= spans), pixel length
                    const parts = String(f[5] || '').split('|');
                    o.curveType = parts[0];
                    o.points = [{ x: o.x, y: o.y }].concat(parts.slice(1).map((p) => { const [px, py] = p.split(':').map(Number); return { x: px, y: py }; }));
                    o.slides = Math.max(1, Number(f[6]) || 1);
                    o.length = Number(f[7]) || 0;
                }
                // hit sample "normalSet:additionSet:index:volume:file" (last field; for holds it follows the end time)
                const hsField = type & 128 ? String(f[5] || '').split(':').slice(1).join(':') : f[type & 2 ? 10 : type & 8 ? 6 : 5];
                if (hsField) { const raw = String(hsField).split(':'); const hs = raw.map(Number); o.normalSet = hs[0] || 0; o.additionSet = hs[1] || 0; o.sampleIndex = hs[2] || 0; o.sampleVolume = hs[3] || 0; o.sampleFile = (raw[4] || '').trim(); }
                if (type & 2) {
                    // per-node sounds and sets (head, repeats, tail)
                    o.edgeSounds = f[8] ? String(f[8]).split('|').map(Number) : null;
                    o.edgeSets = f[9] ? String(f[9]).split('|').map((p) => p.split(':').map(Number)) : null;
                }
                m.objects.push(o);
            }
        }
        m.timing.sort((a, b) => a.time - b.time);
        m.objects.sort((a, b) => a.time - b.time);
        m.mode = Number(m.general.Mode || 0);
        m.audio = m.general.AudioFilename || '';
        m.cs = Number(m.difficulty.CircleSize || 4);
        m.od = Number(m.difficulty.OverallDifficulty || 5);
        m.hp = Number(m.difficulty.HPDrainRate || 5);
        m.ar = m.difficulty.ApproachRate != null ? Number(m.difficulty.ApproachRate) : m.od; // old maps: AR = OD
        m.sliderMultiplier = Number(m.difficulty.SliderMultiplier || 1.4);
        m.sliderTickRate = Number(m.difficulty.SliderTickRate || 1);
        return m;
    }

    /* ---------- writing a zip (stored, not compressed): a skin folder from the desktop app becomes an .osk ---------- */
    const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
    const crc32 = (d) => { let c = 0xffffffff; for (let i = 0; i < d.length; i++) c = CRC[(c ^ d[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
    // files: [{ name: 'sub/file.png', data: Uint8Array }] -> Blob
    function writeZip(files) {
        const enc = new TextEncoder();
        const parts = [], dir = [];
        let offset = 0;
        for (const f of files) {
            const name = enc.encode(f.name), crc = crc32(f.data), size = f.data.length;
            const head = new DataView(new ArrayBuffer(30));
            head.setUint32(0, 0x04034b50, true); head.setUint16(4, 20, true); head.setUint16(6, 0x800, true); // UTF-8 names
            head.setUint32(14, crc, true); head.setUint32(18, size, true); head.setUint32(22, size, true); head.setUint16(26, name.length, true);
            parts.push(head, name, f.data);
            const cd = new DataView(new ArrayBuffer(46));
            cd.setUint32(0, 0x02014b50, true); cd.setUint16(4, 20, true); cd.setUint16(6, 20, true); cd.setUint16(8, 0x800, true);
            cd.setUint32(16, crc, true); cd.setUint32(20, size, true); cd.setUint32(24, size, true); cd.setUint16(28, name.length, true); cd.setUint32(42, offset, true);
            dir.push(cd, name);
            offset += 30 + name.length + size;
        }
        const dirSize = dir.reduce((n, x) => n + x.byteLength, 0);
        const end = new DataView(new ArrayBuffer(22));
        end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
        end.setUint32(12, dirSize, true); end.setUint32(16, offset, true);
        return new Blob([...parts, ...dir, end]);
    }

    window.replayFormats = { parseOsr, parseFrames, readZip, writeZip, parseOsuFile };
})();
