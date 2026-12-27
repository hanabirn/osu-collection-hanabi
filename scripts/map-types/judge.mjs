/* The autoplay analysis of js/type-guess (judge.js says what it answers), for node: judge(text, stars, mode) */
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const window = {};
const ctx = vm.createContext({ window, TextDecoder, console, Map, Math });
for (const f of ['js/replay/formats.js', 'js/replay/curves.js', 'js/type-guess/osu.js', 'js/type-guess/mania.js', 'js/type-guess/judge.js']) vm.runInContext(read(f), ctx);
export const MODELS = { 0: JSON.parse(read('assets/type-guess/osu.json')), 3: JSON.parse(read('assets/type-guess/mania.json')) };
/* text: the .osu file; stars: the difficulty's star rating. null: not a map it can read */
export const judge = (text, stars, mode = 0) => (MODELS[mode] ? window.typeGuess.judge(text, stars, MODELS[mode]) : null);
