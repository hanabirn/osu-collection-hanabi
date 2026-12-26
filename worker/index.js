/* Cloudflare Worker 入口：靜態資源 + 66 個移植過來的 function。
 *
 * 路由對照（左邊是 Netlify 上的網址，必須一字不差地保留，
 * 因為前端 js/ 裡 34 處硬寫了 /.netlify/functions/... 的路徑）：
 *
 *   /.netlify/functions/<name>   -> ROUTES[name]
 *   /.netlify/functions/catalog-data -> catalog-data.js（直接串流 R2，沒有 Netlify 版本）
 *   /c/<id>                      -> collection-share-page?id=<id>   （rewrite，網址列不變）
 *   /gallery.xml                 -> gallery-feed
 *   /chat-media/<id>             -> chat-media（函式從路徑尾端讀 id）
 *   /discord                     -> discord-interactions（Discord bot 的互動端點）
 *   其他                          -> 靜態資源（env.ASSETS）
 */
/* rosu-pp 的 WASM 必須在任何 require 之前就緒。ESM 的 import 保證先於
   模組主體執行，所以這裡拿到的 WebAssembly.Module 一定早於下面的 require
   —— 而 routes.js -> farm-crawl-run -> _farm-crawl-core -> rosu-pp-js 這條
   鏈在載入當下就會用到它（見 scripts/patch-rosu-wasm.mjs）。 */
import rosuWasmModule from '../netlify/functions/node_modules/rosu-pp-js/rosu_pp_js_bg.wasm';
globalThis.__ROSU_WASM_MODULE__ = rosuWasmModule;

const { runWithEnv } = require('../netlify/functions/_cf-env');
/* 要在任何函式發出請求前裝好：對 osu.ppy.sh 的 fetch 改經 Netlify 轉送。 */
require('./osu-relay-fetch').install();
const { ROUTES, CRON_HANDLERS } = require('./routes');
/* 在轉送之後裝：打自己 /.netlify/functions/* 的 fetch 直接呼叫函式（見 internal-fetch.js）。 */
require('./internal-fetch').install(ROUTES);
const {
    worthKv,
    parseMaxAge,
    isPubliclyCacheable,
    readFromKv,
    writeToKv,
} = require('./response-cache');
const { serveCatalogData } = require('./catalog-data');
const { matchScoreCardPng, serveScoreCardPng } = require('./score-card-png');
const { matchSkillCardPng, serveSkillCardPng } = require('./skill-card-png');
const { matchSkillCardJob, serveSkillCardJob } = require('./skill-card-job');
const { matchBotCards, serveBotCards } = require('./bot-cards');
const { matchOwnerNotify, serveOwnerNotify } = require('./owner-notify');
const { matchTypeVoteJob, serveTypeVoteJob } = require('./type-vote-job');
const { serveRenderSettings } = require('./render-settings');
const { matchHowto, serveHowto, matchVideo, serveVideo, matchVideoPage, serveVideoPage, matchThumb, serveThumb, serveRenderApi } = require('./replay-video');
const { matchShare, serveShare, serveShareApi } = require('./replay-share');
const { announceChangelog } = require('./changelog-announce');
const { expireDue } = require('../netlify/functions/_discord-expire');
const { runHealth, kickScoring, kickRoundEnd } = require('../netlify/functions/event-health');
const { runVote } = require('../netlify/functions/_event-vote');
const { sendDaily } = require('../netlify/functions/_type-ask');

const FN_PREFIX = '/.netlify/functions/';

function resolveRoute(url) {
    const path = url.pathname;

    if (path.startsWith(FN_PREFIX)) {
        const name = path.slice(FN_PREFIX.length).replace(/\/$/, '');
        /* 直接串流 R2，不經 adapter、不進回應快取（見 catalog-data.js）。 */
        if (name === 'catalog-data') return { direct: serveCatalogData };
        /* 重播影片的上傳（原始位元組、分段），直接進 R2（replay-video.js）。 */
        if (name === 'replay-render') return { direct: serveRenderApi };
        /* Discord 自動錄影用的設定（皮膚、畫面、自訂版面），從網站同步；皮膚最大 100 MB，直接進 R2（render-settings.js）。 */
        if (name === 'render-settings') return { direct: serveRenderSettings };
        /* 重播的分享連結：上傳重播檔和一張畫面（replay-share.js）。 */
        if (name === 'replay-share') return { direct: serveShareApi };
        const fn = ROUTES[name];
        return fn ? { fn } : null;
    }

    /* 成績卡圖片：Discord 機器人用，雲端瀏覽器截圖網站自己的成績卡（score-card-png.js）。 */
    if (matchScoreCardPng(path)) return { direct: serveScoreCardPng };
    /* 技能雷達卡圖片：Discord /skill 用（skill-card-png.js）。 */
    if (matchSkillCardPng(path)) return { direct: serveSkillCardPng };
    /* /skill 卡片改由 GitHub Actions 畫時，取工作內容、交回圖片（skill-card-job.js）。 */
    if (matchSkillCardJob(path)) return { direct: serveSkillCardJob };
    /* Discord /top 的橫幅、/profile 的圖片：畫圖的工作、存圖、給 Discord 的圖（bot-cards.js）。 */
    if (matchBotCards(path)) return { direct: serveBotCards };
    /* GitHub Actions 的雷達校正、圖的類型抓取，用 bot 私訊站長進度（owner-notify.js）。 */
    if (matchOwnerNotify(path)) return { direct: serveOwnerNotify };
    /* 訪客類型投票的檢查（GitHub Actions）：取票、交回結果（type-vote-job.js）。 */
    if (matchTypeVoteJob(path)) return { direct: serveTypeVoteJob };

    /* Discord 🎬 Render 錄好的重播影片（replay-video.js）。 */
    if (matchVideo(path)) return { direct: serveVideo };
    /* 使用手冊的影片教學（replay-video.js serveHowto）。 */
    if (matchHowto(path)) return { direct: serveHowto };
    if (matchVideoPage(path)) return { direct: serveVideoPage };
    if (matchThumb(path)) return { direct: serveThumb };
    /* 重播的分享連結 /r/{id}：有預覽的頁面，瀏覽器轉到網站的播放器（replay-share.js）。 */
    if (matchShare(path)) return { direct: serveShare };

    /* Discord 的 Interactions Endpoint（Discord 開發者後台登記的網址）。 */
    if (path === '/discord') return { fn: ROUTES['discord-interactions'] };

    /* 以下三條對應 netlify.toml 的 [[redirects]] status=200（rewrite）。
       用 200 rewrite 而不是轉址，網址列要保持原樣。 */
    const share = path.match(/^\/c\/([^/]+)\/?$/);
    if (share) {
        return { fn: ROUTES['collection-share-page'], searchOverride: { id: share[1] } };
    }

    if (path === '/gallery.xml') return { fn: ROUTES['gallery-feed'] };

    /* chat-media 刻意保留原始路徑：函式是從 event.path 的最後一段讀 id 的
       （netlify.toml 註解寫過 :id -> ?id= 的替換在這條路徑上不可靠）。 */
    if (/^\/chat-media\/[^/]+$/.test(path)) return { fn: ROUTES['chat-media'] };

    return null;
}

/* cron 運算式 -> 要跑的排程函式。必須與 wrangler.jsonc 的 triggers.crons
   逐字一致，Cloudflare 是用字串比對把 event.cron 傳回來的。
   原本的排程宣告在 netlify.toml 的 [functions."<name>"] schedule。 */
const CRON_SCHEDULE = {
    '*/10 * * * *': 'farm-crawl-cron',
    // push 原本與 catalog 同為每 30 分鐘，錯開到 :20，不跟 catalog 爬蟲
    // 擠在同一分鐘打 osu! API。catalog 爬蟲已移到 GitHub Actions（見
    // wrangler.jsonc 的 triggers 註解），這裡不再有它的項目。
    // （這裡刻意用行註解：cron 字串裡的斜線加星號會提前終止區塊註解。）
    '20,50 * * * *': 'push-cron',
    '0 */6 * * *': 'community-mappools-crawl-cron',
    '0 6 * * 1': 'wc-mappool-crawl-cron',
};

export default {
    async scheduled(event, env, ctx) {
        /* 每 5 分鐘：Discord 成績訊息下的按鈕，發出 10 分鐘後變灰色不能按（_discord-expire.js）。
           免費方案整個帳號只能有 5 個排程，所以不另開：原本「每小時 20、50 分」的工作
           也由這個排程在 20、50 分時順便做。 */
        let cron = event.cron;
        if (cron === '*/5 * * * *') {
            ctx.waitUntil(expireDue(env).then((r) => console.log('按鈕過期:', r)).catch((err) => console.error('按鈕過期失敗:', err?.stack || err)));
            const min = new Date(event.scheduledTime || Date.now()).getUTCMinutes();
            // once an hour (:45): the server event's health check, a DM to the owner only when something is wrong
            // and at :15, the scoring backup: GitHub is asked to run the scoring when its results are over 75 minutes old
            // the start-day vote (owner 2026-12-11): from 12/14 12:00 UTC until its result is posted (_event-vote.js; nothing to do before)
            ctx.waitUntil(runWithEnv(env, ctx, () => runVote()).then((r) => { if (!r.skip) console.log('開始日期投票:', JSON.stringify(r)); }).catch((err) => console.error('開始日期投票失敗:', err?.stack || err)));
            // and every tick: a round that has just ended is scored at once (kickRoundEnd: one ask a round)
            ctx.waitUntil(runWithEnv(env, ctx, () => kickRoundEnd()).then((r) => { if (r.kicked || r.status) console.log('回合結束算分:', JSON.stringify(r)); }).catch((err) => console.error('回合結束算分失敗:', err?.stack || err)));
            if (min === 15) ctx.waitUntil(runWithEnv(env, ctx, () => kickScoring()).then((r) => console.log('算分備援:', JSON.stringify(r))).catch((err) => console.error('算分備援失敗:', err?.stack || err)));
            if (min === 45) ctx.waitUntil(runWithEnv(env, ctx, () => runHealth()).then((r) => console.log('活動監控:', JSON.stringify(r))).catch((err) => console.error('活動監控失敗:', err?.stack || err)));
            if (min !== 20 && min !== 50) return;
            cron = '20,50 * * * *';
        }
        /* 每 30 分鐘順便把新的「網站更新紀錄」貼到 Discord 頻道（changelog-announce.js）。 */
        if (cron === '20,50 * * * *') {
            ctx.waitUntil(announceChangelog(env)
                .then((r) => console.log('更新公告:', r))
                .catch((err) => console.error('更新公告失敗:', err?.stack || err)));
        }
        /* 每天一次：私訊站長 3 張程式沒把握的圖，問是什麼類型（_type-ask.js）。 */
        if (cron === '20,50 * * * *') {
            ctx.waitUntil(runWithEnv(env, ctx, () => sendDaily(env, new Date(event.scheduledTime || Date.now())))
                .then((r) => { if (r !== 'not now') console.log('圖的類型提問:', r); })
                .catch((err) => console.error('圖的類型提問失敗:', err?.stack || err)));
        }
        const name = CRON_SCHEDULE[cron];
        const handler = name && CRON_HANDLERS[name];
        if (!handler) {
            console.error('沒有對應的排程處理器:', cron);
            return;
        }
        try {
            /* 排程函式原本就是無參數的 exports.handler，回傳 Lambda 形狀的
               物件；這裡只取它的結果寫 log，沒有 HTTP 回應要送。 */
            const result = await runWithEnv(env, ctx, () => handler());
            console.log(`排程 ${name} 完成:`, result?.statusCode, String(result?.body ?? '').slice(0, 300));
        } catch (err) {
            console.error(`排程 ${name} 失敗:`, err?.stack || err);
        }
    },

    async fetch(request, env, ctx) {
        const url = new URL(request.url);

        const route = resolveRoute(url);

        if (!route) return env.ASSETS.fetch(request);
        if (route.direct) {
            try {
                return await route.direct(request, env, url, ctx);
            } catch (err) {
                console.error('direct route failed:', url.pathname, err?.stack || err);
                return new Response(JSON.stringify({ error: 'internal error' }), {
                    status: 500,
                    headers: { 'Content-Type': 'application/json' },
                });
            }
        }
        if (!route.fn) return env.ASSETS.fetch(request);

        /* rewrite 進來的 id 要放進 query，讓函式照原本的
           event.queryStringParameters.id 讀得到。 */
        let effectiveUrl = url;
        if (route.searchOverride) {
            effectiveUrl = new URL(url.toString());
            for (const [k, v] of Object.entries(route.searchOverride)) {
                effectiveUrl.searchParams.set(k, v);
            }
        }

        /* 邊緣快取：還原 Netlify CDN 的行為。
         *
         * 53 個函式都回 Cache-Control（例如 osu-tournaments 的
         * public, max-age=600），在 Netlify 上由它的 CDN 遵守，函式因此
         * 每 10 分鐘才真的跑一次。Cloudflare 預設不快取 Worker 的回應，
         * 於是每個請求都重跑——osu-tournaments 每跑一次就對 osu! 發 25 個
         * 追加請求，實測約一半的請求被上游速率限制擋掉。
         *
         * 只快取 GET，且只在回應自己宣告可公開快取時才存。帶 Authorization
         * 的請求一律不碰快取，避免把某個使用者的私人資料發給別人。 */
        const isCacheable = request.method === 'GET' && !request.headers.has('authorization');
        const cache = caches.default;
        /* 用 effectiveUrl 當快取鍵：/c/<id> 這類 rewrite 會補上 query，
           不同 id 必須是不同的快取項目。 */
        const cacheKey = new Request(effectiveUrl.toString(), { method: 'GET' });

        const kvCacheKey = 'v1:' + effectiveUrl.toString();

        /* 查快取要整段包起來：快取只是加速手段，任何一層出問題都應該
           安靜地退回去實際執行函式，而不是讓請求整個失敗。
           曾經沒包，結果 KV 因為鍵過長丟例外，登入回呼直接變 Error 1101。 */
        if (isCacheable) {
            try {
                const hit = await cache.match(cacheKey);
                if (hit) {
                    const h = new Response(hit.body, hit);
                    h.headers.set('X-Edge-Cache', 'HIT');
                    return h;
                }
                /* caches.default 是各邊緣節點獨立的，KV 這層則是全域共用，
                   冷節點也能命中。見 response-cache.js 的說明。 */
                const kvHit = await readFromKv(env.KV_RESP_CACHE, kvCacheKey);
                if (kvHit) return kvHit;
            } catch (err) {
                console.error('查快取失敗，改為直接執行:', String(err?.message || err));
            }
        }

        try {
            const startedAt = Date.now();
            const response = await runWithEnv(env, ctx, () => route.fn(request, effectiveUrl), url.host);
            const elapsed = Date.now() - startedAt;

            if (isCacheable && response.status === 200) {
                const cc = response.headers.get('cache-control');
                if (isPubliclyCacheable(cc)) {
                    const tagged = new Response(response.body, response);
                    tagged.headers.set('X-Edge-Cache', 'MISS');

                    ctx.waitUntil(
                        cache.put(cacheKey, tagged.clone()).catch((err) => {
                            console.error('cache.put 失敗:', String(err?.message || err));
                        }),
                    );

                    /* 只有產生成本高的回應才進 KV —— KV 免費方案每天
                       1,000 次寫入，便宜的端點不值得佔用配額。 */
                    if (worthKv(url.pathname, elapsed, parseMaxAge(cc))) {
                        ctx.waitUntil(
                            writeToKv(env.KV_RESP_CACHE, kvCacheKey, tagged.clone(), parseMaxAge(cc)).catch(
                                (err) => console.error('KV 快取寫入失敗:', String(err?.message || err)),
                            ),
                        );
                    }
                    return tagged;
                }
            }
            return response;
        } catch (err) {
            console.error('function 未捕捉的例外:', url.pathname, err?.stack || err);
            return new Response(JSON.stringify({ error: 'internal error' }), {
                status: 500,
                headers: { 'Content-Type': 'application/json' },
            });
        }
    },
};
