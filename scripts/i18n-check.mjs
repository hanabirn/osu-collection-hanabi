/* Checks every language source against English (or the Chinese the code is written in) and lists:
   a sentence a language lacks, a {placeholder} a translation dropped or invented, and a row with no
   such language at all. Only warnings: a missing sentence shows in English (pl) or Chinese (others).
     js/i18n/<lang>.js            site text, keyed; compared with js/i18n/en.js
     js/replay/strings.js         replay player, rows keyed by the Chinese
     js/replay/hud-strings.js     custom HUD, same
     netlify/functions/_discord-i18n.js    bot replies (en is the base)
     netlify/functions/_discord-commands.js  command descriptions (Discord locale codes)
   The event page has its own check (scripts/event-i18n.mjs).
   Run: node scripts/i18n-check.mjs        (also run by npm run build)
        node scripts/i18n-check.mjs --all  lists every problem, not the first few per language */
import { readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const SITE_LANGS = ['zh', 'en', 'ja', 'ko', 'ru', 'fr', 'es', 'de', 'pl']; // zh-Hans is made from zh at build time
const ROW_LANGS = ['zh-Hans', 'en', 'ja', 'ko', 'de', 'es', 'fr', 'ru', 'pl'];
const BOT_LANGS = ['en', 'zh', 'zhs', 'ja', 'fr', 'de', 'ru', 'es', 'ko', 'pl'];
const CMD_LANGS = ['en', 'zh-TW', 'zh-CN', 'ja', 'fr', 'de', 'ru', 'es-ES', 'ko', 'pl'];
const ALL = process.argv.includes('--all');

// {n} {name} {0}; a plural form {n|a|b|c} counts as {n}
const holes = (s) => [...new Set([...String(s).matchAll(/\{(\w+)(?:\|[^}]*)?\}/g)].map((m) => m[1]))].sort().join(',');

function report(title, problems) {
    if (!problems.length) return 0;
    console.warn(`i18n ${title}: ${problems.length} problem(s)`);
    for (const p of ALL ? problems : problems.slice(0, 5)) console.warn(`  ${p}`);
    if (!ALL && problems.length > 5) console.warn(`  … (node scripts/i18n-check.mjs --all)`);
    return problems.length;
}

async function siteDicts() {
    const ctx = { I18N: {} };
    vm.createContext(ctx);
    for (const l of SITE_LANGS) vm.runInContext(await readFile(join(ROOT, `js/i18n/${l}.js`), 'utf8'), ctx);
    // pl starts from I18N.en (Object.assign): run it once more on its own to see only what it translates
    const own = { I18N: {} };
    vm.createContext(own);
    vm.runInContext(await readFile(join(ROOT, 'js/i18n/pl.js'), 'utf8'), own);
    ctx.I18N.pl = own.I18N.pl;
    return ctx.I18N;
}

async function rows(file, start) {
    const src = await readFile(join(ROOT, file), 'utf8');
    if (start === 'add') {
        const ctx = { window: { replayTextAdd: (r) => { ctx.out = r; } } };
        vm.createContext(ctx);
        vm.runInContext(src, ctx);
        return ctx.out;
    }
    const m = src.match(start);
    return vm.runInNewContext(`(${m[1]})`);
}

export async function checkI18n() {
    let n = 0;
    const D = await siteDicts();
    const en = D.en;
    for (const l of SITE_LANGS) {
        if (l === 'en') continue;
        const own = D[l];
        const p = [];
        for (const k of Object.keys(en)) {
            if (!(k in own)) { p.push(`missing ${k}`); continue; }
            if (holes(en[k]) !== holes(own[k])) p.push(`placeholders ${k}: en {${holes(en[k])}} ${l} {${holes(own[k])}}`);
        }
        n += report(`site ${l}`, p);
    }
    for (const [file, start] of [['js/replay/strings.js', /const T = (\{[\s\S]*?\n {4}\});/], ['js/replay/hud-strings.js', 'add']]) {
        const T = await rows(file, start);
        for (const l of ROW_LANGS) {
            const p = [];
            for (const [k, r] of Object.entries(T)) {
                if (!r[l]) { p.push(`missing ${JSON.stringify(k).slice(0, 60)}`); continue; }
                if (holes(k) !== holes(r[l])) p.push(`placeholders ${JSON.stringify(k).slice(0, 60)}`);
            }
            n += report(`${file} ${l}`, p);
        }
    }
    const S = await rows('netlify/functions/_discord-i18n.js', /const S = (\{[\s\S]*?\n\});/);
    for (const l of BOT_LANGS) {
        const p = [];
        for (const [k, r] of Object.entries(S)) {
            if (!r[l]) { p.push(`missing ${k}`); continue; }
            if (holes(r.en) !== holes(r[l])) p.push(`placeholders ${k}`);
        }
        n += report(`bot ${l}`, p);
    }
    const { LOC } = require(join(ROOT, 'netlify/functions/_discord-commands.js'));
    for (const l of CMD_LANGS) {
        const p = [];
        for (const [k, r] of Object.entries(LOC)) {
            if (!r[l]) p.push(`missing ${k}`);
            else if (r[l].length > 100) p.push(`${k} is over Discord's 100 characters`);
        }
        n += report(`commands ${l}`, p);
    }
    console.log(n ? `i18n check: ${n} problem(s) (warnings only)` : 'i18n check: every language complete');
    return n;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) checkI18n().catch((e) => { console.error(e); process.exit(1); });
