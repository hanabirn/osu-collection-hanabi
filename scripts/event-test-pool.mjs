/* The owner's test round pool (owner's request 2026-12-10).

   node scripts/event-test-pool.mjs [--draw <file>] [--real <file>] [--out <file>]

   From a separate draw (event-freeze-pool.mjs with a seed of its own, default
   .event-private/test-pool-full.json) it keeps one round per mode and group,
   with the slots of a normal round (osu!/Taiko/Catch NM HD HR DT FM, Mania
   RC RC LN HB SV), and leaves out every beatmap set that is anywhere in the
   real pool (default .event-private/s1-pool.json), so testing gives the owner
   no head start on season 1. Writes .event-private/test-pool.json in the same
   shape as the real pool, to upload as osu-event/test/pool.json.
   Prints counts only, never map names. */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : null; };
const draw = JSON.parse(readFileSync(arg('draw') || join(ROOT, '.event-private', 'test-pool-full.json'), 'utf8'));
const real = JSON.parse(readFileSync(arg('real') || join(ROOT, '.event-private', 's1-pool.json'), 'utf8'));
const out = arg('out') || join(ROOT, '.event-private', 'test-pool.json');

const realSets = new Set();
for (const byGroup of Object.values(real.rounds)) for (const rounds of Object.values(byGroup)) for (const picks of rounds) for (const p of picks) realSets.add(p.setId);

const rounds = {}, maps = {};
let replaced = 0, missing = 0;
for (const [mode, byGroup] of Object.entries(draw.rounds)) {
    rounds[mode] = {};
    for (const [group, allRounds] of Object.entries(byGroup)) {
        // round 2 (RO32) has a normal round's slots (the warm-up has 2 NM and no FM); the others are fallbacks
        const order = [1, 2, 3, 4, 5, 6].filter((i) => allRounds[i]);
        const base = allRounds[1] || [];
        const used = new Set();
        const picks = base.map((_, k) => {
            for (const i of order) {
                const p = allRounds[i][k];
                if (p && p.slot === base[k].slot && !realSets.has(p.setId) && !used.has(p.setId)) {
                    if (i !== 1) replaced++;
                    used.add(p.setId);
                    return p;
                }
            }
            missing++;
            return null;
        }).filter(Boolean);
        rounds[mode][group] = [picks];
        for (const p of picks) (maps[p.md5] = maps[p.md5] || []).push({ mode, group, round: 1, slot: p.slot, beatmapId: p.id });
    }
}
writeFileSync(out, JSON.stringify({ season: 'test', frozenAt: Date.now(), rounds, maps }, null, 1));
const n = Object.values(rounds).reduce((a, g) => a + Object.values(g).reduce((b, r) => b + r[0].length, 0), 0);
console.log(`wrote ${out}: ${n} test maps (${replaced} taken from another round to avoid the real pool, ${missing} slots empty); none of the ${realSets.size} real sets used`);
