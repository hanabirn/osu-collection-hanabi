/* Tests of js/collection-sync.js: two devices and one cloud, in memory. Run: node scripts/sync-test.cjs
   Another version: node scripts/sync-test.cjs <its osu.js> <its collection-sync.js>. */
const fs = require('fs'), vm = require('vm'), path = require('path');
const F = [process.argv[2] || path.join(__dirname, '../js/osu.js'), process.argv[3] || path.join(__dirname, '../js/collection-sync.js')].map((f) => fs.readFileSync(f, 'utf8').replace(/\r/g, ''));
const grab = (n) => { const m = F[0].match(new RegExp(`\\nfunction ${n}\\([\\s\\S]*?\\n}\\n`)); return m ? m[0] : ''; };
const osu = ['getOsuCollection', 'saveOsuCollection', 'packCollection', 'unpackCollection'].map(grab).join('\n');
const wide = (s) => /[^\x00-\xff]/.test(s) ? s.length * 2 : s.length, wait = (ms) => new Promise((r) => setTimeout(r, ms));
function cloud() { return { rev: 0, data: null, delay: 0, puts: 0 }; }
function device(C, { quota = Infinity } = {}) {
    const m = new Map(), size = () => [...m].reduce((n, [k, v]) => n + wide(k) + wide(v), 0), on = {};
    const localStorage = { getItem: (k) => (m.has(k) ? m.get(k) : null), removeItem: (k) => m.delete(k), setItem(k, v) { v = String(v); const old = m.get(k); if (size() - (old === undefined ? 0 : wide(k) + wide(old)) + wide(k) + wide(v) > quota) { const e = new Error('full'); e.name = 'QuotaExceededError'; throw e; } m.set(k, v); } };
    const document = { visibilityState: 'visible', getElementById: () => null, addEventListener: (k, f) => { on[k] = f; } };
    const g = { localStorage, document, console: { error: (...a) => { g.err = a[1]; } }, setTimeout: (f, ms) => setTimeout(f, ms >= 1000 ? ms / 100 : ms), clearTimeout, TextEncoder, TextDecoder, siteLang: 'en', t: (k) => k, escHtml: (s) => s,
        OSU_MODES: ['standard', 'taiko', 'catch', 'mania'], getLoggedInOsuUser: () => ({ id: '1', token: 'x' }),
        async fetch(u, o) { await wait(C.delay); const J = (status, j) => ({ status, json: async () => JSON.parse(JSON.stringify(j)) });
            if (o.method === 'GET') return C.data ? J(200, { data: C.data, rev: C.rev }) : J(404, {});
            const b = JSON.parse(o.body); C.puts++; if (C.rev !== b.baseRev) return J(409, { data: C.data, rev: C.rev }); C.data = b.data; C.rev++; return J(200, { rev: C.rev }); } };
    g.window = g; vm.createContext(g);
    const kv = (n, k, d) => `function get${n}(){return JSON.parse(localStorage.getItem('${k}')||'${d}')} function save${n}(v){localStorage.setItem('${k}',JSON.stringify(v))}\n`;
    vm.runInContext(osu + kv('OsuFavorites', 'f', '[]') + kv('OsuCategories', 'c', '[]') + kv('OsuCategoryMembers', 'm', '{}') + kv('OsuSetNotes', 'n', '{}') + kv('SmartCategories', 's', '{}') + kv('CategoryPins', 'p', '[]') + F[1], g);
    g.sync = () => vm.runInContext('syncCollection()', g); g.on = on; g.m = m; g.asked = 0;
    vm.runInContext("askSyncChoice = async () => { window.asked++; };", g);
    return g;
}
const set = (id, title = 'a') => ({ beatmapset_id: id, title, beatmaps: [{ beatmap_id: id * 10, version: 'v' }] });
const col = (...ids) => ({ standard: ids.map((i) => set(i)), taiko: [], catch: [], mania: [] });
const names = (g) => g.getOsuCategories().map((c) => c.name).sort().join(), ids = (g) => g.getOsuCollection().standard.map((s) => s.beatmapset_id).sort((a, b) => a - b).join();
let bad = 0; const ok = (n, got, want) => { const y = String(got) === String(want); if (!y) bad++; console.log(`${y ? 'ok  ' : 'FAIL'} ${n}${y ? '' : `: got ${got}, want ${want}`}`); };
async function pair(o) { const C = cloud(), a = device(C), b = device(C, o); a.saveOsuCollection(col(1, 2, 3)); a.saveOsuCategories([{ id: 'x', name: 'X' }, { id: 'y', name: 'Y' }]); a.saveOsuCategoryMembers({ x: [1, 2], y: [3] }); a.saveOsuFavorites([1, 2]); a.saveOsuSetNotes({ 1: 'n1', 2: 'n2' }); await wait(90); await b.sync(); return { C, a, b }; }
const drop = (g, id) => { g.saveOsuCategories(g.getOsuCategories().filter((c) => c.id !== id)); const m = g.getOsuCategoryMembers(); delete m[id]; g.saveOsuCategoryMembers(m); };
(async () => {
    { const { a, b } = await pair(); ok('a new device gets all', `${names(b)} ${ids(b)}`, 'X,Y 1,2,3'); drop(a, 'x'); await wait(90); await b.sync(); ok('deleted there, nothing changed here', names(b), 'Y'); }
    { const { a, b } = await pair(); drop(a, 'x'); a.saveOsuCategories([...a.getOsuCategories(), { id: 'z', name: 'Z' }]); await wait(90);
        b.saveOsuCollection(col(1, 2, 3, 4)); b.saveOsuFavorites([1, 2, 3]); await b.sync(); ok('deleted + added there, a map added here', `${names(b)} ${ids(b)} ${b.getOsuFavorites()}`, 'Y,Z 1,2,3,4 1,2,3'); await a.sync(); ok('... and back on the first', `${names(a)} ${ids(a)}`, 'Y,Z 1,2,3,4'); }
    { const { a, b } = await pair(); a.saveOsuCollection(col(1, 3)); a.saveOsuFavorites([1]); await wait(90); b.saveOsuCollection(col(2, 3, 5)); await wait(90); await a.sync(); ok('maps deleted on both sides (409)', `${ids(a)} | ${ids(b)}`, '3,5 | 3,5'); ok('favourite removed there stays removed', b.getOsuFavorites(), '1'); }
    { const { a, b } = await pair(); a.saveOsuCategories([{ id: 'x', name: 'X2' }, { id: 'y', name: 'Y' }]); a.saveOsuSetNotes({ 1: 'new' }); await wait(90); b.saveOsuCategoryMembers({ x: [1], y: [3, 2] }); b.saveOsuSetNotes({ 1: 'n1', 2: 'n2', 3: 'n3' }); await b.sync(); await a.sync();
        ok('renamed there, maps moved here', `${names(a)} ${JSON.stringify(a.getOsuCategoryMembers())}`, 'X2,Y {"x":[1],"y":[3,2]}'); ok('notes', JSON.stringify(a.getOsuSetNotes()), '{"1":"new","3":"n3"}'); }
    { const { C, a, b } = await pair(); C.delay = 60; drop(a, 'x'); await wait(70); drop(a, 'y'); await wait(400); C.delay = 0; ok('a change during an upload is sent too', (C.data.categories || []).length, 0); await b.sync(); ok('... and arrives', names(b), ''); }
    { const { C, a } = await pair(); C.delay = 60; const s = a.sync(); await wait(20); drop(a, 'x'); await s; await wait(300); ok('a change during the check on load is kept', names(a), 'Y'); }
    { const { a, b } = await pair(); drop(a, 'x'); await wait(90); b.localStorage.removeItem('osu_sync_base'); b.saveOsuFavorites([1, 2, 3]); await b.sync(); ok('old device without a base: asks', b.asked, 1); }
    { const { C, a, b } = await pair(); const n = C.puts; await a.sync(); await b.sync(); await a.sync(); await wait(90); ok('nothing changed: nothing sent', C.puts - n, 0); }
    { // the owner's iPhone: 3,136 sets with Japanese titles, 5 MB
        const C = cloud(), a = device(C), big = (n) => { const c = col(); for (let i = 1; i <= n; i++) c.standard.push({ ...set(i, i % 3 ? 'title' : '花火の歌'), pad: 'x'.repeat(740), beatmaps: Array.from({ length: 4 }, (_, k) => ({ beatmap_id: i * 10 + k, version: 'v' })) }); return c; };
        a.saveOsuCollection(big(3000)); a.saveOsuCategories([{ id: 'x', name: 'X' }]); await wait(300); const b = device(C, { quota: 5 * 1024 * 1024 }); await b.sync(); ok('iPhone: 3,000 sets (2.7 million characters) fit', `${b.getOsuCollection().standard.length} ${names(b)} ${b.getOsuCollection().standard[2].title}`, '3000 X 花火の歌');
        const c2 = { standard: [], taiko: [], catch: [], mania: [] }; for (let i = 1; i <= 9000; i++) c2.standard.push({ beatmapset_id: i, title: '花火', artist: 'someone', creator: 'mapper', language: 'Japanese', genre: 'Anime', source: '', beatmaps: Array.from({ length: 4 }, (_, k) => ({ beatmap_id: i * 10 + k, version: 'Insane', difficulty_rating: 5.123, hit_length: 100, total_length: 120, bpm: 180, key_count: 4, mode_int: 0 })) });
        const p = device(cloud(), { quota: 5 * 1024 * 1024 }); let e = ''; try { p.saveOsuCollection(c2); } catch (x) { e = x.name; } ok('iPhone: 9,000 sets fit packed', `${e}${/"packed"/.test(p.m.get('osu_collection') || '')} ${JSON.stringify(p.getOsuCollection()) === JSON.stringify(c2)}`, 'true true'); }
    console.log(bad ? `${bad} FAILED` : 'all passed'); process.exit(bad ? 1 : 0);
})();
