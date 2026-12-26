/* What a difficulty's type votes come to (owner 2026-12-26); used by type-vote.js and worker/type-vote-job.js.
   R2 osu-catalog:
     typevote/m/<beatmap id>.json  { id, set, title, artist, mapper, name, sr, len, bpm, cs, ar, v: { <osu! id>: [types] } }
     typevote/check.json           { at, model, maps: { <id>: { no, low, guess } }, users: [osu! ids set aside] }
                                   from the autoplay analysis (scripts/type-vote-check.mjs on GitHub, every 6 hours)
     typeask/state.json            the owner's own answers (_type-ask.js): they win over any vote
   A type counts from MIN_VOTES votes, once the analysis has looked at the map; a vote it rules out (no) is never
   counted, one it finds very unlikely (low) waits for the owner, and people who vote at random are left out. */
const MIN_VOTES = 10;
const MAX_PICKS = 8; // of 20 types: more is not an answer
const PREFIX = 'typevote/m/', CHECK = 'typevote/check.json';

function tally(map, check, answer, me) {
    const seen = check && check.maps && check.maps[map && map.id];
    const aside = new Set((check && check.users) || []), no = new Set((seen && seen.no) || []), low = new Set((seen && seen.low) || []);
    const votes = {};
    let voters = 0;
    for (const [uid, list] of Object.entries((map && map.v) || {})) {
        if (aside.has(uid)) continue;
        voters++;
        for (const type of list) if (!no.has(type)) votes[type] = (votes[type] || 0) + 1;
    }
    const owner = answer && Array.isArray(answer.ans) ? answer.ans : null;
    const ok = owner || (seen ? Object.keys(votes).filter((type) => votes[type] >= MIN_VOTES && !low.has(type)) : []);
    return { min: MIN_VOTES, max: MAX_PICKS, voters, votes, ok, owner: !!owner, no: [...no], mine: me ? ((map && map.v && map.v[me]) || []) : null };
}

module.exports = { MIN_VOTES, MAX_PICKS, PREFIX, CHECK, tally };
