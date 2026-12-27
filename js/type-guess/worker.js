/* The estimated types of one difficulty, worked out beside the page (js/type-vote.js starts this and asks).
   in: { id, mode, stars }   out: { id, guess: [types] } ([] when it can't tell) */
self.window = self;
importScripts('../replay/formats.js', '../replay/curves.js', 'osu.js', 'mania.js', 'judge.js');
const models = {};
const model = (mode) => (models[mode] = models[mode] || fetch(`/assets/type-guess/${mode === 3 ? 'mania' : 'osu'}.json`).then((r) => {
    if (!r.ok) throw new Error(r.status);
    return r.json();
}).catch((e) => { delete models[mode]; throw e; }));

self.onmessage = async ({ data: { id, mode, stars } }) => {
    let guess = [];
    try {
        const [m, r] = await Promise.all([model(mode), fetch(`/.netlify/functions/osu-file?b=${id}`)]);
        const j = r.ok ? self.typeGuess.judge((await r.json()).text, stars, m) : null;
        if (j) guess = j.guess;
    } catch { /* no estimate, then: the vote bar is as before */ }
    self.postMessage({ id, guess });
};
