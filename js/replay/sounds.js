/* ===== Replay player: hit sounds =====
   soundEvents(mode, map, prep) -> [{ t, names: ['normal-hitnormal', ...], vol }]
   what osu! would play during the replay, in time order:
   - the sample set of an object comes from its own hit sample, else the
     timing section it's in (1 normal, 2 soft, 3 drum), its additions
     (whistle 2, finish 4, clap 8) from its hit sound, the volume likewise;
   - standard: a circle or slider head when hit, slider repeats and ends
     with their own node sounds, ticks, a spinner at its end;
   - taiko: every key press (centre: hitnormal, rim: hitclap), a finish
     for big notes; catch: caught fruit and droplets (as ticks), and caught
     bananas (the skin's metronomelow, else catch-banana, each a step higher:
     osu!lazer's 0.77 + 0.006 per banana; ev.rate is the playback speed);
   - mania: each note when hit.
   A name may be a chain "map:normal-hitclap2>normal-hitclap": the first
   that exists plays. "map:" is a sample in the beatmap's own folder (osu!
   plays those over the skin's when an object or its timing section has a
   custom sample index: 1 normal-hitclap.wav, 2 normal-hitclap2.wav, ...;
   or a hit sample's own file name, which replaces all its sounds); the rest
   are the visitor's skin's samples, else osu!'s defaults (ppy/osu-resources,
   CC BY-NC 4.0). Missing from all of them: silent.
   "layered:" marks a hitnormal osu! adds under whistle / finish / clap; a skin
   with LayeredHitSounds: 0 leaves it out, and mania maps never play it.
   A combo of 20 or more that breaks plays combobreak (osu! wiki, Skinning/Sounds).
   out.loops: sounds held over a stretch [{ t, end, names, vol, pitch? }]:
   a slider's sliderslide (and sliderwhistle) while the cursor follows it,
   a spinner's spinnerspin while it turns (pitch rising with its progress,
   unless the skin sets SpinnerFrequencyModulate: 0); spinnerbonus each
   bonus spin. breakSections(): when each break shows section pass or fail
   (sectionpass / sectionfail and the section-* sign), as stable times it. */
(function () {
    const SETS = { 1: 'normal', 2: 'soft', 3: 'drum' };
    // osu!'s defaults that are not .wav files
    const DEFAULT_EXT = { combobreak: 'mp3', sectionpass: 'mp3', sectionfail: 'mp3' };
    // (comboburst, failsound and the countdown's sounds never use a default: only a skin's own plays,
    // the user's choice)

    function timingAt(map, t) {
        let tp = null;
        for (const p of map.timing) { if (p.time > t + 5) break; tp = p; }
        return tp || { sampleSet: 1, volume: 100 };
    }
    // "normal-hitclap" with the beatmap's own sample for this index in front
    const chain = (name, index, prefix = '') => {
        if (!index) return prefix + name;
        const own = `map:${prefix}${name}${index > 1 ? index : ''}`;
        // taiko also takes the beatmap's plain normal-hitclap2 when it has no taiko- one
        return prefix ? `${own}>map:${name}${index > 1 ? index : ''}>${prefix}${name}` : `${own}>${name}`;
    };
    // the samples for one sound: base set, addition set, hit sound bits, volume, sample index, file
    function resolve(map, t, hitSound, normalSet, additionSet, vol, index, file) {
        const tp = timingAt(map, t);
        const base = SETS[normalSet] || SETS[tp.sampleSet] || 'normal';
        const add = SETS[additionSet] || base;
        const idx = index || tp.sampleIndex || 0;
        const volume = (vol || tp.volume || 100) / 100;
        if (file) return { names: [`map:${file.replace(/\.(wav|ogg|mp3)$/i, '')}`], vol: volume, set: base, idx };
        // a sound with additions but no Normal bit still plays hitnormal under them, as a
        // "layered" sound: marked so the skin's LayeredHitSounds: 0 can drop it (osu!lazer's
        // ConvertHitObjectParser / LegacySkinTransformer, its rewrite of stable)
        const layered = hitSound > 0 && !(hitSound & 1);
        const names = [(layered ? 'layered:' : '') + chain(`${base}-hitnormal`, idx)];
        if (hitSound & 2) names.push(chain(`${add}-hitwhistle`, idx));
        if (hitSound & 4) names.push(chain(`${add}-hitfinish`, idx));
        if (hitSound & 8) names.push(chain(`${add}-hitclap`, idx));
        return { names, vol: volume, set: base, idx };
    }
    // combobreak where a combo of 20 or more ends; list: [{ t, combo }] in time order
    function comboBreaks(list, out) {
        let prev = 0;
        for (const e of list) {
            if (!Number.isFinite(e.t) || e.combo == null) continue;
            if (e.combo < prev && e.combo === 0 && prev >= 20) out.push({ t: e.t, names: ['combobreak'], vol: 1 });
            prev = e.combo;
        }
    }

    // the combo after each judgement, [{ t, combo }] in time order (mania: stable's count,
    // with the long notes' ticks, where the replay has one)
    function comboTimeline(mode, prep) {
        if (mode === 2) return (prep.flat || []).filter((o) => o.kind !== 'banana').map((o) => ({ t: o.time, combo: o.comboAfter }));
        // (stable's mania count steps every 100 ms of a held long note, between judgements)
        if (mode === 3 && prep.comboSteps) return Array.from(prep.comboSteps.times, (t, i) => ({ t, combo: prep.comboSteps.vals[i] }));
        if (mode === 3) return (prep.events || []).map((e) => ({ t: e.judgedAt, combo: prep.comboAt && e.comboAfter ? prep.comboAt(e.judgedAt).combo : e.comboAfter }));
        return (prep.events || []).map((e) => ({ t: e.jt, combo: e.comboAfter }));
    }
    // osu!'s combo milestones (osu! wiki, Gameplay/Combo_milestone): osu! and catch 30, 60,
    // 100 and every 50 after; taiko every 50; mania every 100
    function isMilestone(mode, c) {
        if (mode === 3) return c > 0 && c % 100 === 0;
        if (mode === 1) return c > 0 && c % 50 === 0;
        return c === 30 || c === 60 || (c >= 100 && c % 50 === 0);
    }
    // the times a combo reaches a count that passes the test: [{ t, combo }]
    function comboReaching(mode, prep, test) {
        const out = [];
        let prev = 0;
        for (const e of comboTimeline(mode, prep)) {
            if (!Number.isFinite(e.t) || e.combo == null) continue;
            if (e.combo > prev) for (let c = prev + 1; c <= e.combo; c++) if (test(c)) out.push({ t: e.t, combo: c });
            prev = e.combo;
        }
        return out;
    }

    // stretches of [{t, on}] that are on, joined over gaps shorter than `join` ms
    function stretches(marks, from, to, join) {
        const out = [];
        let start = null;
        for (const m of marks) {
            const t = Math.max(from, Math.min(to, m.t));
            if (m.on && start == null) start = t;
            else if (!m.on && start != null) { out.push({ t: start, end: t }); start = null; }
        }
        if (start != null) out.push({ t: start, end: to });
        const joined = [];
        for (const s of out) {
            const last = joined[joined.length - 1];
            if (last && s.t - last.end < join) last.end = s.end; else joined.push({ ...s });
        }
        return joined.filter((s) => s.end - s.t >= 30);
    }

    function soundEvents(mode, map, prep) {
        const out = [];
        out.loops = [];
        const push = (t, s) => { if (Number.isFinite(t)) out.push({ t, names: s.names, vol: s.vol }); };
        if (mode === 0) {
            for (const o of prep.objs) {
                const src = map.objects[o.index] || {};
                if (o.kind === 'circle') {
                    if (o.headResult && o.headResult !== 'MISS') push(o.headAt, resolve(map, o.time, src.hitSound, src.normalSet, src.additionSet, src.sampleVolume, src.sampleIndex, src.sampleFile));
                } else if (o.kind === 'slider') {
                    const node = (i, t) => {
                        const hs = src.edgeSounds ? src.edgeSounds[i] ?? src.hitSound : src.hitSound;
                        const es = src.edgeSets && src.edgeSets[i] ? src.edgeSets[i] : [src.normalSet, src.additionSet];
                        return resolve(map, t, hs, es[0], es[1], src.sampleVolume, src.sampleIndex);
                    };
                    if (o.headResult && o.headResult !== 'MISS') push(o.headAt, node(0, o.time));
                    let repeat = 0;
                    for (const part of o.parts || []) {
                        if (!part.hit) continue;
                        if (part.type === 'repeat') push(part.time, node(++repeat, part.time));
                        else if (part.type === 'tick') { const s = resolve(map, part.time, 0, src.normalSet, 0, src.sampleVolume, src.sampleIndex); push(part.time, { names: [chain(`${s.set}-slidertick`, s.idx)], vol: s.vol }); }
                    }
                    if (o.result !== 'MISS') push(o.end, node(o.spans, o.end));
                    // the slide while the cursor follows (the body's sample set and whistle)
                    const body = resolve(map, o.time, src.hitSound, src.normalSet, src.additionSet, src.sampleVolume, src.sampleIndex);
                    const add = SETS[src.additionSet] || body.set;
                    const slide = [chain(`${body.set}-sliderslide`, body.idx)];
                    if (src.hitSound & 2) slide.push(chain(`${add}-sliderwhistle`, body.idx));
                    for (const s of stretches(o.track || [], o.time, o.end, 40)) out.loops.push({ ...s, names: slide, vol: body.vol });
                } else if (o.kind === 'spinner') {
                    if (o.result !== 'MISS') push(o.end, resolve(map, o.end, src.hitSound, src.normalSet, src.additionSet, src.sampleVolume, src.sampleIndex, src.sampleFile));
                    // spinnerspin while it turns; its pitch rises with the spins done (0.4x .. 2x, as osu!)
                    const turns = o.turns || [];
                    const marks = turns.map((e, i) => ({ t: e.t, on: i > 0 && e.total !== turns[i - 1].total }));
                    const need = (o.required || 0) * 2 * Math.PI;
                    const progressAt = (t) => { let tot = 0; for (const e of turns) { if (e.t > t) break; tot = e.total; } return need ? Math.min(1, Math.abs(tot) / need) : 1; };
                    const vol = timingAt(map, o.time).volume / 100 || 1;
                    for (const s of stretches(marks, o.time, o.end, 120)) out.loops.push({ ...s, names: ['spinnerspin'], vol, pitch: (t) => 0.4 + 1.6 * progressAt(t) });
                    // spinnerbonus for each whole spin past the required ones and two more (osu!'s bonus spins)
                    let next = (o.required || 0) + 3;
                    for (const e of turns) {
                        while (Math.abs(e.total) / (2 * Math.PI) >= next) { out.push({ t: e.t, names: ['spinnerbonus'], vol }); next++; }
                    }
                }
            }
            comboBreaks(comboTimeline(mode, prep), out);
        } else if (mode === 1) {
            for (const p of prep.presses) {
                const s = resolve(map, p.t, 0, 0, 0, 0);
                out.push({ t: p.t, names: [chain(`${s.set}-${p.centre ? 'hitnormal' : 'hitclap'}`, s.idx, 'taiko-')], vol: s.vol });
            }
            for (const h of prep.hits) {
                if (h.big && h.result && h.result !== 'MISS') { const s = resolve(map, h.time, 0, 0, 0, 0); out.push({ t: h.hitAt, names: [chain(`${s.set}-hitfinish`, s.idx, 'taiko-')], vol: s.vol }); }
            }
            comboBreaks(comboTimeline(mode, prep), out);
        } else if (mode === 2) {
            const bananaNo = new Map(); // a shower's bananas so far
            for (const o of prep.flat) {
                const no = o.kind === 'banana' ? bananaNo.get(o.parent) || 0 : 0;
                if (o.kind === 'banana') bananaNo.set(o.parent, no + 1);
                if (!o.caught) continue;
                const src = map.objects[o.parent] || {};
                if (o.kind === 'banana') {
                    const s = resolve(map, o.time, 0, src.normalSet, 0, src.sampleVolume, src.sampleIndex);
                    if (Number.isFinite(o.time)) out.push({ t: o.time, names: ['metronomelow>catch-banana'], vol: s.vol, rate: 0.77 + no * 0.006 });
                    continue;
                }
                if (o.kind === 'fruit') push(o.time, resolve(map, o.time, src.hitSound, src.normalSet, src.additionSet, src.sampleVolume, src.sampleIndex, src.sampleFile));
                else if (o.kind === 'droplet') { const s = resolve(map, o.time, 0, src.normalSet, 0, src.sampleVolume, src.sampleIndex); push(o.time, { names: [chain(`${s.set}-slidertick`, s.idx)], vol: s.vol }); }
            }
            comboBreaks(comboTimeline(mode, prep), out);
        } else if (mode === 3) {
            for (const n of prep.notes) {
                if (!n.judge || n.judge === 'MISS' || n.hitAt == null) continue;
                const src = map.objects[n.i] || {};
                const s = resolve(map, n.time, src.hitSound, src.normalSet, src.additionSet, src.sampleVolume, src.sampleIndex, src.sampleFile);
                // a mania map's own notes never play the layered hitnormal (osu!lazer's
                // ManiaLegacySkinTransformer); converted maps do
                if (map.mode === 3) s.names = s.names.filter((x) => !x.startsWith('layered:'));
                push(n.hitAt, s);
            }
            comboBreaks(comboTimeline(mode, prep), out);
        }
        out.sort((a, b) => a.t - b.t);
        out.loops.sort((a, b) => a.t - b.t);
        return out;
    }

    // the middle of each break: passed when the health there is at least half
    /* stable's section pass / fail (timings from the 2015 client, as sundeiii/reprise-lazer's
       SectionPassFailOverlay has them): at a break's middle, or 2.88 s before its end when
       that is earlier (not before its start); passed with half health or more when the break
       STARTS; the sound 20 ms (pass) or 130 ms (fail) after. Breaks under 650 ms do nothing. */
    function breakSections(map, hpAt) {
        return (map.breaks || []).filter((b) => b.end - b.start >= 650).map((b) => {
            const d = b.end - b.start;
            const t = d / 2 > 2880 ? b.start + d / 2 : Math.max(b.start, b.end - 2880);
            const pass = hpAt(b.start) >= 0.5;
            return { t, pass, sound: t + (pass ? 20 : 130) };
        });
    }

    /* Web Audio: one context, a gain for all effects, buffers by name */
    // the data of one sample by its chain: the beatmap's, the skin's, osu!'s default
    async function chainData(skin, mapSamples, name) {
        if (name.startsWith('layered:')) {
            // [General] LayeredHitSounds: 0, the hitnormal only where the map asks for it
            const g = skin && skin.ini && skin.ini.general;
            if (g && String(g.LayeredHitSounds ?? '').trim() === '0') return null;
            name = name.slice(8);
        }
        for (const part of name.split('>')) {
            let data = null;
            if (part.startsWith('map:')) data = mapSamples ? await mapSamples(part.slice(4)).catch(() => null) : null;
            else {
                data = skin && skin.sample ? await skin.sample(part).catch(() => null) : null;
                if (!data && !/^(comboburst|failsound|readys|gos|count([123]s)?$)/.test(part)) { try { const res = await fetch(`assets/osu-resources/samples/${part}.${DEFAULT_EXT[part] || 'wav'}`); if (res.ok) data = await res.arrayBuffer(); } catch { /* none */ } }
            }
            if (data) return data.byteLength >= 64 ? data : null; // a blank file found first still silences it
        }
        return null;
    }

    function createMixer(skin, mapSamples) {
        let ctx = null, gain = null;
        const buffers = new Map();
        // SpinnerFrequencyModulate: 0 keeps spinnerspin at one pitch
        const modulate = !(skin && skin.ini && skin.ini.general && String(skin.ini.general.SpinnerFrequencyModulate).trim() === '0');
        const ensure = () => {
            if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return ctx; }
            const AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return null;
            ctx = new AC();
            gain = ctx.createGain();
            gain.connect(ctx.destination);
            gain.gain.value = mixer.volume;
            return ctx;
        };
        const load = (name) => {
            if (buffers.has(name)) return buffers.get(name);
            const p = (async () => {
                if (!ensure()) return null;
                const data = await chainData(skin, mapSamples, name);
                if (!data) return null; // a blank sample plays nothing
                try { return await ctx.decodeAudioData(data); } catch { return null; }
            })();
            buffers.set(name, p);
            return p;
        };
        const mixer = {
            volume: 1,
            setVolume(v) { mixer.volume = v; if (gain) gain.gain.value = v; },
            warm(names) { ensure(); for (const n of names) load(n); },
            // pan: -1 left ear … 1 right ear (a comparison plays each player on one side);
            // delay: seconds from now (the hit sounds come STABLE_LAG_MS after their moment)
            play(names, vol, pan, rate, delay) {
                const when = ctx ? ctx.currentTime + Math.max(0, delay || 0) : 0;
                if (!ensure() || mixer.volume <= 0) return;
                for (const n of names) {
                    load(n).then((buf) => {
                        if (!buf) return;
                        const src = ctx.createBufferSource();
                        src.buffer = buf;
                        if (rate && rate !== 1) src.playbackRate.value = rate;
                        const g = ctx.createGain();
                        g.gain.value = Math.max(0, Math.min(1, vol));
                        src.connect(g);
                        if (pan && ctx.createStereoPanner) { const pn = ctx.createStereoPanner(); pn.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(pn); pn.connect(gain); } else g.connect(gain);
                        src.start(Math.max(when, ctx.currentTime));
                    });
                }
            },
            // a held sound, looped until stop(); pitch(r) sets its speed (spinnerspin)
            // (it ends by itself after maxSec, should nothing stop it: a hidden tab draws no frames)
            loop(names, vol, pan, rate, maxSec) {
                const handle = { stopped: false, srcs: [], stop() { handle.stopped = true; for (const s of handle.srcs) { try { s.stop(); } catch { /* done */ } } }, pitch(r) { if (!modulate) return; for (const s of handle.srcs) s.playbackRate.value = r; } };
                if (!ensure() || mixer.volume <= 0) return handle;
                for (const n of names) {
                    load(n).then((buf) => {
                        if (!buf || handle.stopped || !ctx) return;
                        const src = ctx.createBufferSource();
                        src.buffer = buf; src.loop = true;
                        if (modulate && rate) src.playbackRate.value = rate;
                        const g = ctx.createGain();
                        g.gain.value = Math.max(0, Math.min(1, vol));
                        src.connect(g);
                        if (pan && ctx.createStereoPanner) { const pn = ctx.createStereoPanner(); pn.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(pn); pn.connect(gain); } else g.connect(gain);
                        src.start();
                        if (maxSec > 0) src.stop(ctx.currentTime + maxSec);
                        handle.srcs.push(src);
                    });
                }
                return handle;
            },
            close() { if (ctx) ctx.close().catch(() => {}); ctx = null; },
        };
        return mixer;
    }

    // one sample's file (the skin's, else osu-resources'), for rendering a video's sound offline
    async function sampleData(skin, name, mapSamples) {
        return chainData(skin, mapSamples, name);
    }

    /* osu!stable's hit sounds come about 23 ms after the moment they belong to, against the
       music. Measured in the user's stable recordings (their effect volume is low), with the
       aligned song taken out: the skin's own sample matched against the replay's presses /
       Auto's object times gives std +23.0 (122 hits) and taiko +21.2 (kat, 109 hits); onsets
       by loudness gave std +24.4, taiko +26.4, mania ~+24, catch ~+22 ms */
    const STABLE_LAG_MS = 23;

    window.replaySounds = { STABLE_LAG_MS, soundEvents, createMixer, sampleData, breakSections, comboTimeline, comboReaching, isMilestone };
})();
