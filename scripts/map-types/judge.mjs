/* What the autoplay analysis says about one osu! difficulty (scripts/map-types/analyze.js + model.json):
     no    types the map itself rules out ("cutstreams" where nothing is streamed): votes for them are not counted
     low   types it looks nothing like: only 3 % of the maps players really voted that type score this low,
           so a vote for them waits for the owner
     guess the types it looks like, the surest first */
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const at = (p) => new URL(p, import.meta.url);
const window = {};
const ctx = vm.createContext({ window, TextDecoder, console, Map, Math });
for (const f of ['../../js/replay/formats.js', '../../js/replay/curves.js', './analyze.js']) vm.runInContext(readFileSync(at(f), 'utf8'), ctx);
export const model = JSON.parse(readFileSync(at('./model.json'), 'utf8'));

const longest = (f) => 2 ** f.a_runMax - 1; // notes in the longest fast run
export const RULED_OUT = {
    'skillset/streams': (f) => longest(f) < 5, 'streams/cutstreams': (f) => longest(f) < 5, 'streams/spaced streams': (f) => longest(f) < 5,
    'streams/speed': (f) => longest(f) < 4, 'streams/stamina': (f) => longest(f) < 5 || f.st_time < 0.02, 'streams/bursts': (f) => longest(f) < 3,
    'skillset/jumps': (f) => f.a_jump < 0.05,
    'gimmick/circle only': (f) => f.a_sl > 0.1, 'gimmick/slider only': (f) => f.a_sl < 0.7,
    'sliders/high sv': (f) => f.a_sl < 0.03, 'sliders/complex sv': (f) => f.a_sl < 0.03 || (f.sv_kinds < 2 && f.sv_ch < 0.01),
    'tech/slider tech': (f) => f.a_sl < 0.1, 'sliders/complex slidershapes': (f) => f.a_sl < 0.05,
};

// where osu!'s own definition is clear it decides (osu! wiki, Beatmap tags: precision = circle size 6 and up; checked
// against the players' votes 2026-12-26: right 99 % / 100 % of the time, better than the learned model)
const DEFINED = { 'skillset/precision': (f) => f.cs >= 6, 'gimmick/slider only': (f) => f.a_sl > 0.95, 'gimmick/circle only': (f) => f.a_sl === 0 };

const run = (t, x) => { while (Array.isArray(t)) t = x[t[0]] < t[1] ? t[2] : t[3]; return t; };

/* text: the .osu file; stars: the difficulty's star rating. null: not a map it can read */
export function judge(text, stars) {
    const f = window.mapAnalyze.features(window.replayFormats.parseOsuFile(text), stars);
    if (!f) return null;
    const x = model.features.map((k) => f[k]);
    const no = [], low = [], guess = [];
    for (const [type, m] of Object.entries(model.types)) {
        const s = m.trees.reduce((a, t) => a + run(t, x), m.base);
        if (RULED_OUT[type] && RULED_OUT[type](f)) no.push(type);
        else if (DEFINED[type]) { if (DEFINED[type](f)) guess.push([9, type]); else if (s < m.lo) low.push(type); }
        else if (s < m.lo) low.push(type);
        else if (s >= m.th) guess.push([s - m.th, type]);
    }
    return { no, low, guess: guess.sort((a, b) => b[0] - a[0]).map((g) => g[1]).slice(0, 6) };
}
