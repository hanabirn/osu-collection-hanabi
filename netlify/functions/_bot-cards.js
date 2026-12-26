/* The Discord bot's /top (each play's name as a link with that map's banner under it) and /profile (five picture
   pages) — owner 2026-12-25. Messages use Discord's Components V2 (at most 40 components and 4,000 characters of
   text a message; no embeds): 10 plays a page = 20 components + the header, the menu and the page buttons.

   The pictures are drawn by the site's own page /bot-card?job=<job> (js/bot-card.js) in Cloudflare Browser Rendering:
   - openJob() keeps what to draw in R2 (botcard/job/<id>.json); the id (128 random bits) is what lets the page
     read the job and store its pictures. The interaction token stays in R2, the page never gets it.
   - the page puts each picture in R2 (botcard/p/<name>.webp) and says when it is done; worker/bot-cards.js then
     edits the Discord message.
   - a banner is kept by score, so a play drawn once shows at once for everybody afterwards.
   R2 osu-replays deletes everything after 90 days (its lifecycle rule). No KV: the free plan has 1,000 writes a day.
   Cloudflare's free plan has 10 browser minutes a day. After that GitHub Actions opens the same page (about a minute,
   no daily limit; .github/workflows/bot-card.yml). If that fails too, the message stays as text. */
const L = require('./_discord-lib');
const { t, getLocale } = require('./_discord-i18n');
const { getOsuToken } = require('./_osu-auth');
const PRIV = require('./_private-scores');
const RS = require('./_render-status');

const V2 = 1 << 15; // IS_COMPONENTS_V2
const PER_PAGE = 10, TOP_MAX = 200;
const BANNER_V = 1, PROFILE_V = 1; // raise when the drawing changes, so old pictures aren't used
const TABS = ['overview', 'stats', 'top', 'mods', 'about'];
const SITE_LANG = { zh: 'zh', zhs: 'zh-Hans', en: 'en', ja: 'ja', fr: 'fr', de: 'de', ru: 'ru', es: 'es', ko: 'ko', pl: 'pl' };
const JOB_ID = /^[a-f0-9]{32}$/;
const FILE = /^[a-z0-9.-]{3,80}$/;
const CARD_WORKFLOW = 'bot-card.yml';
const newId = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
const ticketKey = (id) => `botcard/gh/${id}.json`;
const endKey = (id) => `botcard/job/${id}.end`;
const jobKey = (id) => `botcard/job/${id}.json`;
const picKey = (name) => `botcard/p/${name}.webp`;
const picUrl = (origin, name) => `${origin}/bot-card/p/${name}.webp`;
const hookOf = (app, token) => `https://discord.com/api/v10/webhooks/${app}/${token}/messages/@original`;

const patch = (hook, components) => fetch(hook, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ flags: V2, components, allowed_mentions: { parse: [] } }),
}).then(async (r) => { if (!r.ok) console.error('bot card message:', r.status, (await r.text().catch(() => '')).slice(0, 400)); return r; }).catch((e) => { console.error('bot card message:', e && e.message); return null; });

const text = (content) => ({ type: 10, content });
const cut = (s, n) => { const a = [...String(s || '')]; return a.length > n ? `${a.slice(0, n - 1).join('').trimEnd()}…` : a.join(''); };
/* A name inside [name](link). Discord shows a backslash there as it is, so nothing is escaped (seen live
   2026-12-25: "HANABI\_RN"). The signs that would become formatting are swapped for ones that look the same:
   * ` ~~ || always, _ only when there are two or more (one alone does nothing), and the name's own [ ]. */
const md = (s) => {
    const x = String(s).replace(/\*/g, '∗').replace(/`/g, 'ˋ').replace(/~~/g, '∼∼').replace(/\|\|/g, 'ǀǀ').replace(/\\/g, '⧵').replace(/\[/g, '［').replace(/\]/g, '］');
    return (x.match(/_/g) || []).length > 1 ? x.replace(/_/g, 'ˍ') : x;
};
// ready: which of these pictures R2 has already
async function haveAll(r2, names) {
    const got = await Promise.all(names.map((n) => r2.head(picKey(n)).catch(() => null)));
    return new Set(names.filter((_, i) => got[i]));
}

/* --- /top --------------------------------------------------------------- */

// what the message and the banner need of one score, from either score format of osu! or a private server's
function slimScore(s, rank, apiMode) {
    const { hitCounts } = require('./_score-calc');
    const mi = { osu: 0, taiko: 1, fruits: 2, mania: 3 }[apiMode] ?? 0;
    const bs = s.beatmapset || {}, bm = s.beatmap || {};
    let miss = 0;
    try { miss = hitCounts(s, mi).misses || 0; } catch { /* shown without */ }
    const mods = (s.mods || []).map((m) => (typeof m === 'string' ? { a: m } : { a: m.acronym, set: !!(m.settings && Object.keys(m.settings).length) })).filter((m) => m.a && m.a !== 'CL');
    // the order players write them in: HDDT, EZHD, HDHR…
    const order = ['NF', 'EZ', 'HD', 'DT', 'NC', 'HT', 'DC', 'HR', 'SD', 'PF', 'FL'], at = (m) => order.indexOf(m.a) + 1 || 99;
    mods.sort((p, q) => at(p) - at(q));
    const max = s.maximum_statistics || {};
    return {
        n: rank, id: String(s.id || ''), pp: Number(s.pp) || 0, acc: (Number(s.accuracy) || 0) * 100, combo: s.max_combo || 0, miss,
        // combo the map gives: only osu! and catch scores of the new format say it
        max: bm.max_combo || (max.legacy_combo_increase ? (max.great || 0) + max.legacy_combo_increase : 0),
        perfect: !!(s.perfect || s.is_perfect_combo || s.legacy_perfect), grade: s.rank, mods: mods.map((m) => m.a), custom: mods.some((m) => m.set),
        bid: bm.id, sid: bs.id || bm.beatmapset_id, title: bs.title || '', ver: bm.version || '', sr: Number(bm.difficulty_rating) || 0,
        // a map made for another mode (a convert): the pp function can't work out its FC
        conv: !!(bm.mode && bm.mode !== apiMode && apiMode !== 'osu'), replay: s.replay !== false && s.has_replay !== false,
    };
}
/* The stars with the play's mods (DT, HR, EZ, HT, FL, HD…): osu! gives only the map's own (difficulty_rating) with a
   score, so each play with such mods is asked for (attributes), kept a day at the edge. Not answered: undefined. */
const SAME_STARS = new Set(['NF', 'SD', 'PF', 'CL', 'SO', 'AC', 'SG', 'MU', 'BR', 'V2', 'SV2']);
async function modStars(token, s, mode) {
    const mods = (s.mods || []).filter((m) => m && !SAME_STARS.has(m.acronym || m))
        .map((m) => (typeof m === 'string' ? m : m.settings && Object.keys(m.settings).length ? { acronym: m.acronym, settings: m.settings } : m.acronym));
    const bid = s.beatmap && s.beatmap.id;
    if (!mods.length || !bid) return undefined;
    const cache = typeof caches !== 'undefined' && caches.default;
    const key = `https://osu.hanabirn.xyz/_stars/${bid}/${mode}/${encodeURIComponent(JSON.stringify(mods))}?v=${encodeURIComponent((s.beatmap && s.beatmap.checksum) || '')}`;
    try {
        const hit = cache && await cache.match(key);
        if (hit) return Number(await hit.text()) || undefined;
        const r = await fetch(`https://osu.ppy.sh/api/v2/beatmaps/${bid}/attributes`, {
            method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({ mods, ruleset: mode }), signal: AbortSignal.timeout(3000),
        });
        const v = r.ok ? Number(((await r.json()).attributes || {}).star_rating) : 0;
        if (!(v > 0)) return undefined;
        if (cache) await cache.put(key, new Response(String(v), { headers: { 'Cache-Control': 'public, max-age=86400' } }));
        return v;
    } catch { return undefined; }
}
// 5.70★, or 5.70★ → 7.91★ when the mods change it (as /recent writes it)
const starsText = (s) => (!s.sr ? (s.srm ? ` · ${s.srm.toFixed(2)}★` : '') : s.srm && Math.abs(s.srm - s.sr) >= 0.005 ? ` · ${s.sr.toFixed(2)}★ → ${s.srm.toFixed(2)}★` : ` · ${s.sr.toFixed(2)}★`);
const bannerName = (s) => `t${BANNER_V}-${s.id.replace(/[^a-z0-9]/gi, '')}-${Math.round(s.pp * 100)}`.toLowerCase();

/* view: { u: { id, name, cc, url }, mode, page, total, sv: { tag, label }, rows: [slimScore] } */
function topComponents(origin, view, ready, note) {
    const { u, mode, page, total, sv, rows } = view;
    const pages = Math.max(1, Math.ceil(total / PER_PAGE));
    const flag = L.flagEmoji(u.cc);
    const inner = [text(`### [${md(u.name)}](${u.url})${flag ? ` ${flag}` : ''} · ${L.MODE_LABEL[mode]}${sv.label ? ` (${sv.label})` : ''} Top ${total}${note ? `\n-# ${note}` : ''}`)];
    for (const s of rows) {
        const name = bannerName(s), pic = ready.has(name);
        const link = `**${s.n}.** [${md(cut(s.title, 46))} [${md(cut(s.ver, 26))}]](https://osu.ppy.sh/b/${s.bid})${starsText(s)}`;
        const line = `${L.gradeTag(s.grade)}${s.mods.length ? ` **+${s.mods.join('')}**` : ''} · **${L.fmtNum(Math.round(s.pp))}pp** · ${s.acc.toFixed(2)}% · ${L.fmtNum(s.combo)}x${s.miss ? ` · ${s.miss}✕` : ''}`;
        inner.push(text(pic ? link : `${link}\n${line}`));
        if (pic) inner.push({ type: 12, items: [{ media: { url: picUrl(origin, name) }, description: cut(`${s.title} [${s.ver}] ${Math.round(s.pp)}pp ${s.acc.toFixed(2)}%`, 200) }] });
    }
    const out = [{ type: 17, accent_color: L.PINK, components: inner }];
    const rec = rows.filter((s) => s.id && s.replay);
    if (rec.length) {
        out.push({ type: 1, components: [{ type: 3, custom_id: 'rendsel', placeholder: t('render_pick'),
            options: rec.map((s) => ({ label: cut(`#${s.n} ${s.title} [${s.ver}]`, 100), value: `${mode}|${s.id}` })) }] });
    }
    // tops|<user>|<mode>|<page>|<which button>|<total>|<country>|<server tag>|<name>
    const cid = (p, k) => `tops|${u.id}|${mode}|${Math.max(0, Math.min(pages - 1, p))}|${k}|${total}|${u.cc || ''}|${sv.tag}|${u.name}`.slice(0, 100);
    const btn = (label, p, k, off) => ({ type: 2, style: 2, label, custom_id: cid(p, k), disabled: off });
    out.push({ type: 1, components: [
        btn('⏮', 0, 'f', page === 0), btn('◀', page - 1, 'p', page === 0),
        { type: 2, style: 2, label: `${page + 1} / ${pages}`, custom_id: `topn|${page}`, disabled: true },
        btn('▶', page + 1, 'n', page >= pages - 1), btn('⏭', pages - 1, 'l', page >= pages - 1),
    ] });
    return out;
}

async function osuBest(token, userId, mode, limit, offset) {
    const p = new URLSearchParams({ mode, limit: String(limit), offset: String(offset) });
    const r = await fetch(`https://osu.ppy.sh/api/v2/users/${userId}/scores/best?${p}`, { headers: { Authorization: `Bearer ${token}`, 'x-api-version': '20240529' } });
    if (!r.ok) throw new Error(`osu! API ${r.status}`);
    return r.json();
}
/* How many top plays there are: osu! gives at most 200. The 200th is asked for; without one the player's own
   count (scores_best_count) is used, and without that the last page is found by counting. */
async function countBest(token, u, mode) {
    if ((await osuBest(token, u.id, mode, 1, TOP_MAX - 1)).length) return TOP_MAX;
    const n = Number(u.scores_best_count);
    if (n > 0) return Math.min(TOP_MAX, n);
    const [a, b] = await Promise.all([osuBest(token, u.id, mode, 100, 0), osuBest(token, u.id, mode, 100, 100)]);
    return a.length + b.length;
}

/* One page of /top into the message. who: { id, name, cc }; total null: counted here (the first page). */
async function showTop({ env, origin, interaction, who, user, mode, page, total, sv, svTag, svLabel }) {
    const hook = hookOf(interaction.application_id, interaction.token);
    const token = await getOsuToken();
    let rows;
    if (sv.priv) {
        const all = await sv.priv.scores(who.id, 'best', mode, sv.type, 100);
        total = all.length;
        page = Math.max(0, Math.min(Math.ceil(total / PER_PAGE) - 1, page));
        rows = await PRIV.withOfficialMaps(all.slice(page * PER_PAGE, (page + 1) * PER_PAGE), token);
    } else {
        [rows, total] = await Promise.all([osuBest(token, who.id, mode, PER_PAGE, page * PER_PAGE), total || countBest(token, user || who, mode)]);
    }
    if (!rows.length) return patch(hook, [text(t('top_none', { name: who.name, mode: L.MODE_LABEL[mode] }))]);
    const view = {
        u: { ...who, url: sv.priv ? sv.priv.profileUrl(who.id, mode, sv.type) : `https://osu.ppy.sh/users/${who.id}/${mode}` },
        mode, page, total, sv: { tag: svTag, label: svLabel }, rows: rows.map((s, i) => slimScore(s, page * PER_PAGE + i + 1, mode)),
    };
    const r2 = env && env.R2_REPLAYS;
    (await Promise.all(rows.map((s) => modStars(token, s, mode)))).forEach((v, i) => { if (v) view.rows[i].srm = v; });
    const names = view.rows.map(bannerName);
    const ready = r2 ? await haveAll(r2, names) : new Set();
    const missing = view.rows.filter((s) => !ready.has(bannerName(s)));
    const draw = missing.length > 0 && canDraw(env);
    await patch(hook, topComponents(origin, view, ready, draw ? t('card_drawing') : ''));
    if (!draw) return null;
    return startDrawing(env, origin, {
        kind: 'top', hook, locale: getLocale(), view, names: missing.map(bannerName),
        page: { kind: 'top', mode, rows: missing.map((s) => ({ ...s, file: bannerName(s) })) },
    });
}

/* --- /profile ----------------------------------------------------------- */

const num = (v) => (v == null || !Number.isFinite(Number(v)) ? null : Number(v));
// a short print of the numbers on the pictures: the same numbers → the same pictures, no drawing
function stampOf(s) {
    let h = 5381;
    for (const c of JSON.stringify(s)) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0;
    return h.toString(36);
}
const profileName = (id, mode, tag, lang, stamp, tab) => `p${PROFILE_V}-${id}-${mode}-${(tag || 'osu').replace('.', '')}-${lang}-${stamp}-${tab}`.toLowerCase();

function slimUser(u) {
    const s = u.statistics || {}, g = s.grade_counts || {};
    const hist = (u.rank_history && u.rank_history.data) || (u.rankHistory && u.rankHistory.data) || [];
    return {
        id: u.id, name: u.username, cc: u.country_code || (u.country && u.country.code) || '', country: (u.country && u.country.name) || '', team: (u.team && u.team.name) || '',
        pp: num(s.pp), rank: num(s.global_rank), crank: num(s.country_rank || (s.rank && s.rank.country)), acc: num(s.hit_accuracy), plays: num(s.play_count), time: num(s.play_time),
        lvl: num(s.level && s.level.current), lvlp: num(s.level && s.level.progress), best: num(u.rank_highest && u.rank_highest.rank), hist: hist.map(Number).filter((n) => n > 0),
        grades: [g.ss, g.ssh, g.s, g.sh, g.a].map((x) => num(x) || 0),
        ranked: num(s.ranked_score), total: num(s.total_score), hits: num(s.total_hits), combo: num(s.maximum_combo), watched: num(s.replays_watched_by_others),
        h: [s.count_300, s.count_100, s.count_50, s.count_miss].map(num),
        kudosu: num(u.kudosu && u.kudosu.total), badges: (u.badges || []).length, badge: (u.badges || []).slice(0, 4).map((b) => ({ d: cut(b.description, 80), y: String(b.awarded_at || '').slice(0, 4) })),
        medals: u.user_achievements ? u.user_achievements.length : null, joined: String(u.join_date || '').slice(0, 10), followers: num(u.follower_count), mapf: num(u.mapping_follower_count),
        supporter: u.is_supporter == null ? null : u.is_supporter ? Math.max(1, Number(u.support_level) || 1) : 0, posts: num(u.post_count), title: u.title || '', names: (u.previous_usernames || []).slice(0, 6),
    };
}

/* view: { u: slimUser, mode, tab, sv: { tag, label }, url, stamp, lang } */
function profileComponents(origin, view, ready, note, tabs = true) {
    const { u, mode, tab, sv, url, stamp, lang } = view;
    const name = profileName(u.id, mode, sv.tag, lang, stamp, tab);
    const flag = L.flagEmoji(u.cc);
    const inner = [text(`### [${md(u.name)}](${url})${flag ? ` ${flag}` : ''} · ${L.MODE_LABEL[mode]}${sv.label ? ` (${sv.label})` : ''}${note ? `\n-# ${note}` : ''}`)];
    if (ready.has(name)) inner.push({ type: 12, items: [{ media: { url: picUrl(origin, name) }, description: cut(`${u.name} · ${t(`tab_${tab}`)}`, 200) }] });
    else if (u.pp !== undefined) {
        const row = (k, v) => `${k} **${v}**`;
        const E = L.GRADE_EMOJI, G = u.grades;
        inner.push(text([
            [row('PP', u.pp != null ? L.fmtNum(Math.round(u.pp)) : '—'), row(t('f_global_rank'), u.rank ? `#${L.fmtNum(u.rank)}` : '—'), row(t('f_country_rank', { cc: u.cc || t('country_word') }), u.crank ? `#${L.fmtNum(u.crank)}` : '—')].join(' · '),
            [row(t('f_acc'), u.acc != null ? `${u.acc.toFixed(2)}%` : '—'), row(t('f_playcount'), L.fmtNum(u.plays)), row(t('f_playtime'), u.time != null ? t('hours', { n: L.fmtNum(Math.round(u.time / 3600)) }) : '—')].join(' · '),
            [row(t('f_level'), u.lvl ?? '—'), row(t('f_max_combo'), L.fmtNum(u.combo))].join(' · '),
            `${E.SS}${L.fmtNum(G[0])} ${E.SSH}${L.fmtNum(G[1])} ${E.S}${L.fmtNum(G[2])} ${E.SH}${L.fmtNum(G[3])} ${E.A}${L.fmtNum(G[4])}`,
        ].join('\n')));
    }
    const out = [{ type: 17, accent_color: L.rankColor(u.rank), components: inner }];
    // prof|<user>|<mode>|<tab>|<server tag>|<lang>|<stamp>|<rank>|<cc>|<name>
    if (tabs) out.push({ type: 1, components: TABS.map((k) => ({ type: 2, style: k === tab ? 1 : 2, label: t(`tab_${k}`),
        custom_id: `prof|${u.id}|${mode}|${k}|${sv.tag}|${lang}|${stamp}|${u.rank || ''}|${u.cc || ''}|${u.name}`.slice(0, 100) })) });
    return out;
}

async function showProfile({ env, origin, interaction, user, mode, tab, sv, svTag, svLabel }) {
    const hook = hookOf(interaction.application_id, interaction.token);
    const u = slimUser(user), lang = SITE_LANG[getLocale()] || 'en';
    const url = sv.priv ? sv.priv.profileUrl(u.id, mode, sv.type) : `https://osu.ppy.sh/users/${u.id}/${mode}`;
    const view = { u, mode, tab, sv: { tag: svTag, label: svLabel }, url, stamp: stampOf(u), lang };
    const nameOf = (k) => profileName(u.id, mode, svTag, lang, view.stamp, k);
    const r2 = env && env.R2_REPLAYS;
    const ready = r2 ? await haveAll(r2, TABS.map(nameOf)) : new Set();
    if (ready.has(nameOf(tab))) return patch(hook, profileComponents(origin, view, ready, ''));
    const draw = canDraw(env);
    await patch(hook, profileComponents(origin, view, ready, draw ? t('card_drawing') : '', false));
    if (!draw) return null;
    let scores = null;
    if (sv.priv) { // osu!'s own are read by the page itself (/bot-card/scores), so the Worker needn't parse 200 scores
        const all = await sv.priv.scores(u.id, 'best', mode, sv.type, 100).catch(() => []);
        scores = await PRIV.withOfficialMaps(all, await getOsuToken().catch(() => null));
    }
    const cover = (user.cover && user.cover.url) || user.cover_url || '';
    return startDrawing(env, origin, {
        kind: 'profile', hook, locale: getLocale(), view, names: TABS.map(nameOf), osuUser: sv.priv ? null : u.id, mode,
        img: { avatar: user.avatar_url || '', cover },
        page: { kind: 'profile', mode, lang, server: svLabel, u, scores, cover: !!cover, tabs: [tab, ...TABS.filter((k) => k !== tab)].map((k) => ({ k, file: nameOf(k) })) },
    });
}

/* A tab pressed: the picture that is there already, at once; else null (the caller draws again). */
async function profileTabAt({ env, origin, id, svLabel, profileUrl }) {
    const [, uid, mode, tab, tag, lang, stamp, rank, cc, ...rest] = id.split('|');
    if (!/^\d{1,12}$/.test(uid) || !TABS.includes(tab) || !/^[a-z0-9]{1,12}$/.test(stamp) || !env || !env.R2_REPLAYS) return null;
    const name = profileName(uid, mode, tag, lang, stamp, tab);
    if (!FILE.test(name) || !(await env.R2_REPLAYS.head(picKey(name)).catch(() => null))) return null;
    const view = { u: { id: uid, name: rest.join('|'), cc, rank: Number(rank) || null }, mode, tab, sv: { tag, label: svLabel }, url: profileUrl, stamp, lang };
    return L.json({ type: L.R.UPDATE_MESSAGE, data: { flags: V2, components: profileComponents(origin, view, new Set([name]), ''), allowed_mentions: { parse: [] } } });
}

/* --- drawing ------------------------------------------------------------ */

const ghToken = (env) => env.GH_DISPATCH_TOKEN || process.env.GH_DISPATCH_TOKEN;
const canDraw = (env) => !!(env && env.R2_REPLAYS && ((env.CF_ACCOUNT_ID && env.CF_BROWSER_TOKEN) || ghToken(env)));

// the job into R2, then /bot-card/draw through the Worker itself (env.SELF): that request may run on after the bot's 30 s
async function startDrawing(env, origin, job) {
    const id = newId();
    await env.R2_REPLAYS.put(jobKey(id), JSON.stringify({ ...job, origin, at: Date.now() }));
    const req = new Request(`${origin}/bot-card/draw?job=${id}`, { method: 'POST' });
    await (env.SELF ? env.SELF.fetch(req) : fetch(req)).catch((e) => console.error('bot card draw:', e && e.message));
    return null;
}

/* The message of a job as it is now: the pictures R2 has, the rest as text. Skipped when the message has moved on
   (another page or tab was opened while this one was being drawn). */
async function finishJob(env, job, last, note = '') {
    const cur = await fetch(job.hook).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const buttons = ((cur && cur.components) || []).filter((r) => r.type === 1).flatMap((r) => r.components || []);
    const v = job.view;
    if (job.kind === 'top') {
        const at = buttons.find((b) => String(b.custom_id || '').startsWith('topn|'));
        if (at && at.custom_id !== `topn|${v.page}`) return;
        await patch(job.hook, topComponents(job.origin, v, await haveAll(env.R2_REPLAYS, v.rows.map(bannerName)), note));
        return;
    }
    if (buttons.length) return; // its tabs are there: already shown, maybe on another tab by now
    const name = profileName(v.u.id, v.mode, v.sv.tag, v.lang, v.stamp, v.tab);
    const ready = await haveAll(env.R2_REPLAYS, [name]);
    if (!ready.size && !last) return;
    await patch(job.hook, profileComponents(job.origin, v, ready, note, ready.size > 0));
}

/* The job to GitHub Actions. Its logs are public, so it gets a ticket that only the workflow can change for the job
   (worker/bot-cards.js claim). true when GitHub took it; the message then says it takes about a minute. */
async function drawOnGithub(env, id, job) {
    const token = ghToken(env);
    if (!token) return false;
    const ticket = newId();
    try {
        await env.R2_REPLAYS.put(ticketKey(ticket), JSON.stringify({ job: id }));
        const r = await fetch(`https://api.github.com/repos/${RS.REPO}/actions/workflows/${CARD_WORKFLOW}/dispatches`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'hanabi-bot', 'Content-Type': 'application/json' },
            body: JSON.stringify({ ref: 'main', inputs: { ticket } }),
        });
        if (!r.ok) { console.error('bot card dispatch:', r.status, (await r.text().catch(() => '')).slice(0, 200)); return false; }
    } catch (e) { console.error('bot card dispatch:', e && e.message); return false; }
    await finishJob(env, job, true, t('card_drawing_gh'));
    return true;
}

module.exports = { md, V2, PER_PAGE, TOP_MAX, TABS, JOB_ID, FILE, jobKey, picKey, patch, hookOf, text, slimScore, slimUser, bannerName, topComponents, profileComponents, osuBest, showTop, showProfile, profileTabAt, finishJob, drawOnGithub, CARD_WORKFLOW, ticketKey, endKey };
