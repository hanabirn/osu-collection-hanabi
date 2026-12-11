/* Server event (伺服器活動): draw and freeze a season's whole map pool.

   node scripts/event-freeze-pool.mjs [--seed <secret>] [--site <url>] [--out <file>]

   1. Draws every mode × group × round with the site's own draw
      (/.netlify/functions/event-pools?draw=<seed>, the live pool data).
   2. Downloads each map's .osu from osu.ppy.sh and keeps its md5: a replay
      is accepted only for that exact version of the map.
   3. Writes <out> (default .event-private/<season>-pool.json), in the shape
      event-submit.js reads from the R2 bucket osu-event at <season>/pool.json:
        { season, seed, frozenAt, rounds: { <mode>: { <group>: [ [pick × 5] × 7 ] } },
          maps: { <md5>: [ { mode, group, round, slot, beatmapId } ] } }

   The seed decides every map of every round, so it stays secret: a random
   one is made when none is given, and it is kept only inside the output,
   which must never be committed (.event-private/ is git-ignored). Upload
   it yourself once it looks right:
     npx wrangler r2 object put osu-event/s1/pool.json --remote --file .event-private/s1-pool.json */
import { createHash, randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { SEASON } = require('../netlify/functions/_event-core.js');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : null; };
const seed = arg('seed') || randomBytes(12).toString('hex');
const site = (arg('site') || 'https://osu.hanabirn.xyz').replace(/\/$/, '');
const out = arg('out') || join(ROOT, '.event-private', `${SEASON.id}-pool.json`);
const UA = 'Mozilla/5.0 (compatible; HanabiOsuSite/1.0; +https://osu.hanabirn.xyz/)';

async function osuMd5(id) {
    for (const wait of [0, 800, 2500]) {
        if (wait) await new Promise((r) => setTimeout(r, wait));
        try {
            const res = await fetch(`https://osu.ppy.sh/osu/${id}`, { headers: { 'User-Agent': UA } });
            if (res.status === 404) return null;
            const buf = Buffer.from(await res.arrayBuffer());
            if (res.ok && buf.includes('[HitObjects]')) return createHash('md5').update(buf).digest('hex');
        } catch { /* try again */ }
    }
    return null;
}

const res = await fetch(`${site}/.netlify/functions/event-pools?draw=${encodeURIComponent(seed)}`);
if (!res.ok) throw new Error(`draw failed: HTTP ${res.status}`);
const { draws } = await res.json();

const rounds = {}, maps = {}, missing = [];
let done = 0;
const total = draws.reduce((a, d) => a + d.rounds.reduce((b, r) => b + r.picks.length, 0), 0);
for (const d of draws) {
    (rounds[d.mode] ||= {})[d.group] = [];
    for (const r of d.rounds) {
        const picks = [];
        for (const p of r.picks) {
            const md5 = await osuMd5(p.map.id);
            done++;
            if (done % 20 === 0) console.log(`${done} / ${total}`);
            if (!md5) { missing.push(`${d.mode} ${d.group} r${r.round} ${p.slot} b${p.map.id}`); continue; }
            picks.push({ slot: p.slot, md5, ...p.map });
            (maps[md5] ||= []).push({ mode: d.mode, group: d.group, round: r.round, slot: p.slot, beatmapId: p.map.id });
            await new Promise((ok) => setTimeout(ok, 250)); // be gentle with osu.ppy.sh
        }
        rounds[d.mode][d.group].push(picks);
    }
}

await mkdir(dirname(out), { recursive: true });
await writeFile(out, JSON.stringify({ season: SEASON.id, seed, frozenAt: new Date().toISOString(), rounds, maps }));
console.log(`wrote ${out}: ${Object.keys(maps).length} map versions, ${done - missing.length} picks`);
if (missing.length) {
    console.log(`\n${missing.length} map(s) could not be downloaded (deleted or broken): draw again with another seed.`);
    for (const m of missing) console.log('  ' + m);
    process.exitCode = 1;
}
