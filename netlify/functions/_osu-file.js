/* A beatmap's .osu file from osu.ppy.sh, for the pp / pattern services.
   osu! sometimes answers with an error or an empty page (about one request in
   three at busy times), so a failed try is repeated twice with a short pause
   before giving up. Only a real map file counts: it has [HitObjects]. */
const UA = 'Mozilla/5.0 (compatible; HanabiOsuSite/1.0; +https://osu.hanabirn.xyz/)';
const PAUSES = [0, 400, 1000];

async function fetchOsuFile(beatmapId) {
    for (const ms of PAUSES) {
        if (ms) await new Promise((r) => setTimeout(r, ms));
        try {
            const res = await fetch(`https://osu.ppy.sh/osu/${beatmapId}`, { headers: { 'User-Agent': UA } });
            if (res.status === 404) return null; // no such map: trying again won't help
            const text = res.ok ? await res.text() : '';
            if (text && text.includes('[HitObjects]')) return text;
        } catch { /* network trouble: try again */ }
    }
    return null;
}

module.exports = { fetchOsuFile };
