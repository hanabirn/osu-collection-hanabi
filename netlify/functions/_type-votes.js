/* What a difficulty's type votes come to (owner 2026-12-26); used by type-vote.js and worker/type-vote-job.js.
   R2 osu-catalog:
     typevote/m/<beatmap id>.json  { id, set, title, artist, mapper, name, sr, len, bpm, cs, ar, m: mode (none = 0), v: { <osu! id>: [types] } }
     typevote/check.json           { at, model, maps: { <id>: { no, low, guess } }, users: [osu! ids set aside] }
                                   from the autoplay analysis (scripts/type-vote-check.mjs on GitHub, every 6 hours)
     typeask/state.json            the owner's own answers (_type-ask.js), for difficulties nobody had voted on (free):
                                   they stand until the public votes count (owner 2026-12-26)
   A type counts from MIN_VOTES votes, once the analysis has looked at the map; a vote it rules out (no) is never
   counted, one it finds very unlikely (low) needs LOW_VOTES, and people who vote at random are left out. */
const MIN_VOTES = 10, LOW_VOTES = 20;
const MAX_PICKS = 8; // of 20-odd types: more is not an answer
// what an osu!mania difficulty can be voted (osu!: TYPES in _type-ask.js); the same as TV_GROUPS in js/type-vote.js and assets/type-guess/mania.json
const MANIA_TYPES = [
    'skillset/streams', 'skillset/speedjack', 'skillset/wristjack', 'skillset/tech', 'skillset/reading',
    'style/jumpstream', 'style/handstream', 'style/chordstream', 'style/chordjack', 'style/longjack', 'style/mixed rice', 'style/dump',
    'streams/stamina', 'streams/speed', 'streams/bursts',
    'style/LN coordination', 'style/LN density', 'style/LN mixed', 'style/LN release', 'gimmick/LN inverse', 'style/generic hybrid', 'tech/technical hybrid',
    'sliders/complex sv', 'sliders/low sv',
];
const TAIKO_TYPES = [
    'skillset/streams', 'skillset/tech', 'skillset/reading', 'tech/complex snap',
    'streams/speed', 'streams/stamina', 'streams/bursts',
    'style/double bpm', 'style/mono-heavy', 'style/finisher-heavy', 'style/tnt',
    'sliders/complex sv',
];
const CATCH_TYPES = [
    'tech/jump', 'skillset/streams', 'skillset/precision', 'skillset/reading', 'skillset/tech',
    'tech/wiggles', 'tech/flow', 'tech/antiflow', 'tech/hyperwalks',
    'gimmick/no hyperdashes', 'gimmick/long sliders',
];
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
    const voted = seen ? Object.keys(votes).filter((type) => votes[type] >= (low.has(type) ? LOW_VOTES : MIN_VOTES)) : [];
    const owner = !voted.length && answer && answer.free && Array.isArray(answer.ans) ? answer.ans.filter((type) => !no.has(type)) : [];
    const ok = voted.length ? voted : owner;
    return { min: MIN_VOTES, max: MAX_PICKS, voters, votes, ok, owner: !!owner.length, no: [...no], mine: me ? ((map && map.v && map.v[me]) || []) : null };
}

module.exports = { MIN_VOTES, LOW_VOTES, MAX_PICKS, MANIA_TYPES, TAIKO_TYPES, CATCH_TYPES, PREFIX, CHECK, tally };
