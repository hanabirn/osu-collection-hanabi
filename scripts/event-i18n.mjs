/* The event page's languages (owner 2026-12-12: all 9 site languages, added in steps).
   js/event/event-page.js writes every sentence as L(繁中, English). This makes js/event/i18n/<lang>.js for the
   other languages, keyed by the Traditional sentence ({0} {1} … for the parts filled in at run time):
     zh-Hans  from the Traditional text by OpenCC (twp -> cn), like js/i18n/zh-Hans.js; scripts/event-i18n/zh-Hans.json
            fixes a few by hand
     others   from scripts/event-i18n/<lang>.json: { rounds: [7], s: { 繁中: translation }, info: { sub, cols,
              why, poolsrc }, mult: [[label, x]], infoFrom: { field: hash of the Traditional text } }
   It lists what is missing, unused or out of date, so a changed sentence is never left behind.
   Run: node scripts/event-i18n.mjs        (also run by npm run build)
        node scripts/event-i18n.mjs --list ja   prints the sentences ja lacks, as JSON to fill in */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import * as acorn from 'acorn';
import * as OpenCC from 'opencc-js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const LANGS = ['zh-Hans', 'ja', 'ko', 'fr', 'ru', 'es', 'de', 'pl']; // keep in step with EV_LANGS in js/event/event-page.js
const CJK = /[㐀-鿿]/;

const hash = (s) => createHash('sha1').update(s).digest('hex').slice(0, 10);
const keyOf = (n) => (n.type === 'Literal' && typeof n.value === 'string' ? n.value
    : n.type === 'TemplateLiteral' ? n.quasis.map((q, i) => q.value.cooked + (i < n.expressions.length ? `{${i}}` : '')).join('') : null);

export async function eventSource() {
    const src = await readFile(join(ROOT, 'js/event/event-page.js'), 'utf8');
    const ast = acorn.parse(src, { ecmaVersion: 'latest' });
    const keys = new Set(), info = {}, unkeyed = [];
    let rounds = null, mult = null;
    (function walk(n) {
        if (!n || typeof n.type !== 'string') return;
        if (n.type === 'CallExpression' && n.callee.type === 'Identifier' && n.callee.name === 'L' && n.arguments.length === 2) {
            const k = keyOf(n.arguments[0]);
            if (k != null && k !== '') keys.add(k);
            // L(p.zh, p.en) and L(why[0], why[1]) read sentences picked up below; anything else needs a fixed sentence
            else if (k == null && n.arguments[0].type !== 'MemberExpression') unkeyed.push(src.slice(n.start, n.end).slice(0, 80));
        }
        // made-up sim phase names ({ zh: '報名中', en: … }) and the scoring examples' notes (['繁中', 'English'])
        if (n.type === 'Property' && n.key.name === 'zh' && n.value.type === 'Literal' && CJK.test(n.value.value)) keys.add(n.value.value);
        if (n.type === 'ArrayExpression' && n.elements.length === 2 && n.elements.every((e) => e && e.type === 'Literal' && typeof e.value === 'string') && CJK.test(n.elements[0].value)) keys.add(n.elements[0].value);
        if (n.type === 'VariableDeclarator' && n.id.name === 'ROUND_ZH') rounds = n.init.elements.map((e) => e.value);
        if (n.type === 'VariableDeclarator' && n.id.name === 'INFO_ZH') {
            for (const p of n.init.properties) {
                const v = p.value;
                if (v.type === 'Literal') { info[p.key.name] = v.value; continue; }
                // ${MULT_TABLE([...])} becomes {MULT}; its rows go to mult
                info[p.key.name] = v.quasis.map((q, i) => q.value.cooked + (i < v.expressions.length ? '{MULT}' : '')).join('');
                for (const e of v.expressions) if (e.callee && e.callee.name === 'MULT_TABLE') mult = vm.runInNewContext('(' + src.slice(e.arguments[0].start, e.arguments[0].end) + ')');
            }
            return;
        }
        for (const k in n) { const v = n[k]; if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v.type === 'string') walk(v); }
    })(ast);
    return { keys: [...keys], rounds, info, mult, unkeyed };
}

// the characters of the server's Chinese error messages, for zh-Hans (errText in the page)
async function serverChars() {
    const { readdir } = await import('node:fs/promises');
    let text = '';
    for (const f of await readdir(join(ROOT, 'netlify/functions'))) if (/^event-.*\.js$/.test(f)) text += await readFile(join(ROOT, 'netlify/functions', f), 'utf8');
    return [...new Set(text.match(/[㐀-鿿]/g) || [])];
}

const placeholders = (s) => (s.match(/\{\d+\}/g) || []).sort().join(',');

export async function buildEventLocales({ quiet = false } = {}) {
    const E = await eventSource();
    const out = join(ROOT, 'js/event/i18n');
    await mkdir(out, { recursive: true });
    const report = {};
    for (const lang of LANGS) {
        let D;
        const problems = [];
        if (lang === 'zh-Hans') {
            const cc = OpenCC.Converter({ from: 'twp', to: 'cn' });
            const conv = (t) => cc(t).replace(/帐号/g, '账号'); // the mainland spelling
            const s = {};
            for (const k of E.keys) s[k] = conv(k);
            const info = {};
            for (const [k, v] of Object.entries(E.info)) info[k] = conv(v);
            const chars = {};
            for (const c of await serverChars()) { const h = conv(c); if (h !== c) chars[c] = h; }
            // a few sentences read better by hand (scripts/event-i18n/zh-Hans.json: { s: { 繁中: 简体 } })
            const fix = join(ROOT, 'scripts/event-i18n/zh-Hans.json');
            if (existsSync(fix)) for (const [k, v] of Object.entries(JSON.parse(await readFile(fix, 'utf8')).s || {})) { if (k in s) s[k] = v; else problems.push(`unused: ${k}`); }
            D = { rounds: E.rounds.map(conv), s, info: { ...info, mult: E.mult.map(([a, b]) => [conv(a), b]) }, chars };
        } else {
            const file = join(ROOT, 'scripts/event-i18n', `${lang}.json`);
            const J = existsSync(file) ? JSON.parse(await readFile(file, 'utf8')) : { s: {} };
            const s = {};
            for (const k of E.keys) {
                if (!(k in J.s)) { problems.push(`missing: ${k}`); continue; }
                if (placeholders(k) !== placeholders(J.s[k])) problems.push(`placeholders differ: ${k}`);
                s[k] = J.s[k];
            }
            for (const k of Object.keys(J.s)) if (!E.keys.includes(k)) problems.push(`unused: ${k}`);
            const join2 = (v) => (Array.isArray(v) ? v.join('\n') : v);
            let info = null;
            if (J.info) {
                info = {};
                for (const [k, v] of Object.entries(E.info)) {
                    if (!J.info[k]) { problems.push(`info.${k} missing`); continue; }
                    if ((J.infoFrom || {})[k] !== hash(v)) problems.push(`info.${k} out of date (the Traditional text changed; then set infoFrom.${k} = ${hash(v)})`);
                    info[k] = join2(J.info[k]);
                }
                if (J.mult) info.mult = J.mult; else problems.push('mult missing');
                if (Object.keys(info).length <= 1) info = null;
            } else problems.push('info missing');
            if (!J.rounds || J.rounds.length !== 7) problems.push('rounds missing');
            D = { rounds: J.rounds || null, s, info };
        }
        await writeFile(join(out, `${lang}.js`), `/* made by scripts/event-i18n.mjs: do not edit */\n(window.EVENT_I18N = window.EVENT_I18N || {})[${JSON.stringify(lang)}] = ${JSON.stringify(D)};\n`);
        report[lang] = problems;
        if (!quiet) console.log(`event ${lang}: ${Object.keys(D.s).length}/${E.keys.length} sentences${problems.length ? `, ${problems.length} to look at` : ''}`);
    }
    if (E.unkeyed.length && !quiet) console.log(`event: ${E.unkeyed.length} L() call(s) with no fixed sentence (use a template literal):\n  ` + E.unkeyed.join('\n  '));
    return { report, E };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
    const i = process.argv.indexOf('--list');
    const { report, E } = await buildEventLocales({ quiet: i > 0 });
    if (i > 0) {
        const lang = process.argv[i + 1];
        const file = join(ROOT, 'scripts/event-i18n', `${lang}.json`);
        const J = existsSync(file) ? JSON.parse(await readFile(file, 'utf8')) : { s: {} };
        console.log(JSON.stringify({ missing: E.keys.filter((k) => !(k in J.s)), infoFrom: Object.fromEntries(Object.entries(E.info).map(([k, v]) => [k, hash(v)])) }, null, 1));
    } else for (const [lang, p] of Object.entries(report)) if (p.length) console.log(`\n${lang}:\n  ` + p.join('\n  '));
}
