/* Netlify Blobs' "automatic" siteID/token injection (getStore(name) with no
   config) only works for the newer Functions v2 runtime — it does NOT work
   in the classic Lambda-compatible format this project uses everywhere
   (exports.handler = async (event) => {...}, matching osu-avatar.js etc.),
   confirmed by hitting MissingBlobsEnvironmentError on a real deploy. So the
   siteID/token have to be supplied explicitly here, sourced from env vars
   (NETLIFY_BLOBS_SITE_ID = Project ID from Netlify's Site configuration >
   General > Project information; NETLIFY_BLOBS_TOKEN = a personal access
   token from User settings > Applications > New access token). */
const { getStore: netlifyGetStore } = require('@netlify/blobs');
const { getCloudflareStore } = require('./_cf-store');

/* 在 Cloudflare Workers 上跑時換成 KV/R2 的替身（介面相同，見 _cf-store.js）；
   在 Netlify 上 getCloudflareStore() 回 null，走原本的 Blobs 路徑不變。
   下面 14 個 getXStore() 因此一行都不用改，舊站也仍然部署得動。 */
function getStore(opts) {
    return getCloudflareStore(opts.name) ?? netlifyGetStore(opts);
}

function getCollectionsStore() {
    return getStore({
        name: 'osu-public-collections',
        siteID: process.env.NETLIFY_BLOBS_SITE_ID,
        token: process.env.NETLIFY_BLOBS_TOKEN,
    });
}

function getSkinBackupsStore() {
    return getStore({
        name: 'osu-skin-backups',
        siteID: process.env.NETLIFY_BLOBS_SITE_ID,
        token: process.env.NETLIFY_BLOBS_TOKEN,
    });
}

function getFarmMapsStore() {
    return getStore({
        name: 'osu-farm-maps',
        siteID: process.env.NETLIFY_BLOBS_SITE_ID,
        token: process.env.NETLIFY_BLOBS_TOKEN,
    });
}

function getSkinScreenshotsStore() {
    return getStore({
        name: 'osu-skin-screenshots',
        siteID: process.env.NETLIFY_BLOBS_SITE_ID,
        token: process.env.NETLIFY_BLOBS_TOKEN,
    });
}

// Ranked-catalog metadata index (artist / language / genre / source / feat.),
// built by catalog-crawl-cron.js — see _catalog-crawl-core.js. Separate from
// the farm-maps store: no star floor, no PP, one lean record per beatmapSET.
function getCatalogStore() {
    return getStore({
        name: 'osu-catalog',
        siteID: process.env.NETLIFY_BLOBS_SITE_ID,
        token: process.env.NETLIFY_BLOBS_TOKEN,
    });
}

// Small key/value bucket for site-wide counters (currently just the "like
// this site" total — see site-likes.js).
function getSiteStatsStore() {
    return getStore({
        name: 'osu-site-stats',
        siteID: process.env.NETLIFY_BLOBS_SITE_ID,
        token: process.env.NETLIFY_BLOBS_TOKEN,
    });
}

// Official World Cup mappools (OWC / TWC / MWC 4K+7K / CWC, every year),
// parsed from the ppy/osu-wiki markdown by wc-mappool-crawl-cron.js — see
// _wc-mappools-core.js. Near-static: one weekly sweep, hash-compared.
function getWcMappoolsStore() {
    return getStore({
        name: 'osu-wc-mappools',
        siteID: process.env.NETLIFY_BLOBS_SITE_ID,
        token: process.env.NETLIFY_BLOBS_TOKEN,
    });
}

// Public chat room (chat-list/chat-send/chat-delete.js) — one ring-buffered
// message array plus a per-user last-post-time key for the send cooldown.
function getChatStore() {
    return getStore({
        name: 'osu-chat',
        siteID: process.env.NETLIFY_BLOBS_SITE_ID,
        token: process.env.NETLIFY_BLOBS_TOKEN,
    });
}

// Chat room image/GIF attachments (chat-upload/chat-media.js) — one binary
// blob per upload keyed `media:<id>`, with { mime, authorId } metadata.
// Separate store from getChatStore()'s JSON so the (larger, binary) media
// bytes never get pulled in when a plain message read just wants the array.
function getChatMediaStore() {
    return getStore({
        name: 'osu-chat-media',
        siteID: process.env.NETLIFY_BLOBS_SITE_ID,
        token: process.env.NETLIFY_BLOBS_TOKEN,
    });
}

// Community-authored tournament mappools (community-mappools-*.js) — the
// crowd-sourced counterpart to the auto-crawled getWcMappoolsStore(). One
// `pool:<tournamentSlug>--<mode>` doc per tournament+mode (deterministic id
// = automatic dedup), plus an `index` array for browsing, a shared
// `beatmaps:cache`, and per-user `lastEditAt:` cooldown keys.
function getCommunityMappoolsStore() {
    return getStore({
        name: 'osu-community-mappools',
        siteID: process.env.NETLIFY_BLOBS_SITE_ID,
        token: process.env.NETLIFY_BLOBS_TOKEN,
    });
}

// Direct messages (dm-conversations/dm-messages/dm-send/dm-read.js) —
// per-conversation message arrays (conv:<minId>:<maxId>) plus each user's
// own inbox summary (index:<userId>), same store as the send cooldown key.
function getDmStore() {
    return getStore({
        name: 'osu-dm',
        siteID: process.env.NETLIFY_BLOBS_SITE_ID,
        token: process.env.NETLIFY_BLOBS_TOKEN,
    });
}

// Comments on a published gallery collection (gallery-comments-*.js) — one
// ring-buffered array per collection owner (comments:<ownerId>), plus each
// commenter's own last-post-time key for the send cooldown. Separate from
// getCollectionsStore() since this is a distinct, independently-growing
// concern (moderation/spam surface) from the collection data itself.
function getGalleryCommentsStore() {
    return getStore({
        name: 'osu-gallery-comments',
        siteID: process.env.NETLIFY_BLOBS_SITE_ID,
        token: process.env.NETLIFY_BLOBS_TOKEN,
    });
}

// Discord bot state (discord-interactions.js) — currently just the osu!
// account link map, key `link:<discordUserId>` -> { osuUserId, osuUsername,
// linkedAt }, so /pp /recent /top can be called with no argument.
function getDiscordBotStore() {
    return getStore({
        name: 'osu-discord-bot',
        siteID: process.env.NETLIFY_BLOBS_SITE_ID,
        token: process.env.NETLIFY_BLOBS_TOKEN,
    });
}

// Mini-games (games-daily.js / games-hilo.js): the cached daily puzzle
// (`daily:<YYYY-MM-DD>` -> resolved puzzle incl. the server-only answer) and
// per-user results / streaks (`daily-result:<date>:<userId>`,
// `streak:<userId>`, `hilo-best:<userId>`).
function getGamesStore() {
    return getStore({
        name: 'osu-games',
        siteID: process.env.NETLIFY_BLOBS_SITE_ID,
        token: process.env.NETLIFY_BLOBS_TOKEN,
    });
}

// Server event (伺服器活動): drawn pool, players, uploaded replays, results.
// Its own R2 bucket, so replays are kept as long as the owner wants (see
// _event-core.js for the keys).
function getEventStore() {
    return getStore({
        name: 'osu-event',
        siteID: process.env.NETLIFY_BLOBS_SITE_ID,
        token: process.env.NETLIFY_BLOBS_TOKEN,
    });
}

module.exports = { getEventStore, getCollectionsStore, getSkinBackupsStore, getFarmMapsStore, getSkinScreenshotsStore, getSiteStatsStore, getCatalogStore, getWcMappoolsStore, getCommunityMappoolsStore, getChatStore, getChatMediaStore, getDmStore, getGalleryCommentsStore, getDiscordBotStore, getGamesStore };
