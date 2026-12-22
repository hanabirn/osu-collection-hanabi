// A quick check of the built module: a 4K stream and a 4K jack chart, 1.0x and 1.5x.
const create = require(process.argv[2]);
create().then((M) => {
    const run = (rows, rate, goal = 0.93) => {
        const n = rows.length, pn = M._malloc(n * 4), pt = M._malloc(n * 4), po = M._malloc(32);
        rows.forEach(([b, t], i) => { M.HEAPU32[(pn >> 2) + i] = b; M.HEAPF32[(pt >> 2) + i] = t; });
        const k = M._mina_calc(pn, pt, n, rate, goal, 4, po);
        const out = Array.from(M.HEAPF32.subarray(po >> 2, (po >> 2) + 8)).map((x) => +x.toFixed(2));
        M._free(pn); M._free(pt); M._free(po);
        return [k, out];
    };
    const stream = Array.from({ length: 1200 }, (_, i) => [1 << [0, 2, 1, 3][i % 4], 1 + i * 0.09]);
    const jack = Array.from({ length: 1200 }, (_, i) => [i % 8 < 4 ? 1 : 8, 1 + i * 0.11]);
    console.log('version', M._mina_version());
    console.log('stream 1.0x', run(stream, 1)); console.log('stream 1.5x', run(stream, 1.5)); console.log('jack 1.0x', run(jack, 1));
});
