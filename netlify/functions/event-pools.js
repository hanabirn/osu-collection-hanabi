/* Map pools for the server event (伺服器活動), read side.
   GET → per mode / rank group / round / slot: how many maps can be drawn and
   their star spread (see _event-pools-core.js). Each call also moves the
   pool crawl along a little (at most once a minute), so the first calls
   after a deploy fill the star ratings without a secret-gated trigger. */
const { runEventCrawl, buildSummary, buildBuckets, drawEvent, STATE_KEY, EVENT_WIKI } = require('./_event-pools-core');
const { getWcMappoolsStore } = require('./_blobs-store');

const HEADERS = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const CRAWL_GAP_MS = 60 * 1000;

exports.handler = async (event) => {
    if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: HEADERS, body: '' };
    if (event.httpMethod !== 'GET') return { statusCode: 405, headers: HEADERS, body: JSON.stringify({ error: 'Method not allowed' }) };
    try {
        const qs = event.queryStringParameters || {};
        // ?draw=<seed>: a sample draw of all 7 rounds for every mode and group (owner preview).
        if (qs.draw) {
            const { buckets } = await buildBuckets();
            const draws = [];
            for (const mode of ['standard', 'taiko', 'catch', 'mania']) for (const group of ['A', 'B']) draws.push(drawEvent(buckets, mode, group, String(qs.draw).slice(0, 40)));
            return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ seed: qs.draw, draws }) };
        }
        const state = (await getWcMappoolsStore().get(STATE_KEY, { type: 'json' })) || {};
        let crawl = null;
        const swept = Object.keys(state.swept || {}).length;
        const due = !state.lastRunAt || (state.resolveQueue || []).length || swept < EVENT_WIKI.length || Date.now() - (state.lastSweepAt || 0) > 7 * 86400000;
        if (due && Date.now() - (state.lastRunAt || 0) > CRAWL_GAP_MS) crawl = await runEventCrawl(8000);
        const summary = await buildSummary();
        return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ crawl, queueLeft: crawl ? crawl.queueLeft : (state.resolveQueue || []).length, summary }) };
    } catch (err) {
        return { statusCode: 500, headers: HEADERS, body: JSON.stringify({ error: err.message }) };
    }
};
