'use strict';
/* 收藏預覽圖 (2026-12 redesign): 工具 > 下載一張收藏預覽圖 opens a preview
   with a style picker, then saves the card as a PNG (html-to-image, the same
   downloadShareCardPng() as the other cards).

   Covers come through this site's own /osu-cover proxy: assets.ppy.sh sends
   no CORS headers, so html-to-image could not draw them otherwise.
   Figures come from sdCompute() (js/stats-dashboard.js).

   Three styles, the visitor picks (user's choice 2026-12-10): A 封面牆,
   B 歌單, C 直式收藏卡. */

const CC_W = { A: 1200, B: 1200, C: 1080 };
const CC_H = { A: 675, B: 675, C: 1350 };
let ccStyle = 'A';

/* Covers straight from assets.ppy.sh for the preview; ccForExport() swaps them to this
   site's /osu-cover proxy before the PNG is drawn (assets.ppy.sh sends no CORS headers).
   full: the whole background (fullsize.jpg) for square tiles, the wide strip loses heads. */
function ccCover(id, full) { return `https://assets.ppy.sh/beatmaps/${id}/covers/${full ? 'fullsize' : 'cover@2x'}.jpg`; }
function ccForExport(el) {
    const swap = str => str.replace(/https:\/\/assets\.ppy\.sh\/beatmaps\/(\d+)\/covers\/(fullsize|cover@2x)\.jpg/g,
        (m, id, k) => `/.netlify/functions/osu-cover?id=${id}${k === 'fullsize' ? '&size=full' : ''}`);
    el.querySelectorAll('[style*="assets.ppy.sh"]').forEach(n => n.setAttribute('style', swap(n.getAttribute('style'))));
}
function ccUser() { return typeof getLoggedInOsuUser === 'function' ? getLoggedInOsuUser() : null; }

/* the sets whose covers go on the card: favourites first, then newest */
function ccPickSets(d, n) {
    const fav = new Set(typeof getOsuFavorites === 'function' ? getOsuFavorites() : []);
    const byNew = d.sets.slice().sort((a, b) => (b.addedAt || '').localeCompare(a.addedAt || ''));
    const out = [...byNew.filter(s => fav.has(s.beatmapset_id)), ...byNew.filter(s => !fav.has(s.beatmapset_id))];
    return out.slice(0, n);
}

function ccStarBar(d) {
    const total = d.stars.reduce((a, b) => a + b, 0) || 1;
    return `<div class="cc-stars">${d.stars.map((n, i) => n ? `<span style="flex:${n};background:${starRatingColor(i + 0.5)}"></span>` : '').join('')}</div>
        <div class="cc-stars-x"><span>${sdEsc(t('cc_stars_low'))}</span><span>${sdEsc(t('cc_stars_high'))}</span></div>`;
}
function ccModes(d) {
    const total = d.modes.reduce((t, [, n]) => t + n, 0) || 1;
    return `<div class="cc-modes">${d.modes.map(([m, n]) => `<div class="cc-mode"><span style="color:${SD_MODE_COLORS[m]}">${modeIconSvg(m)}</span><b>${sdFmt(n)}</b><i>${Math.round(n / total * 100)}%</i></div>`).join('')}</div>`;
}
function ccWho(d) {
    const u = ccUser();
    return `<div class="cc-who">${u ? `<img src="/.netlify/functions/osu-avatar?id=${u.id}" alt="">` : '<span class="cc-logo">osu!</span>'}
        <div><b>${sdEsc(u ? u.username : t('cc_my_collection'))}</b><span>${u ? sdEsc(t('cc_osu_collection')) : ''}</span></div></div>`;
}
const ccFoot = () => `<div class="cc-foot"><span class="cc-brand">Hanabi</span><span>${sdEsc(location.host)}</span></div>`;

function ccCardA(d) { // cover wall
    const sets = ccPickSets(d, 24);
    return `<div class="cc cc--a">
        <div class="cc-wall">${sets.map(s => `<div style="background-image:url('${ccCover(s.beatmapset_id)}')"></div>`).join('')}</div>
        <div class="cc-a-shade"></div>
        <div class="cc-a-body">
            ${ccWho(d)}
            <div class="cc-big"><b>${sdFmt(d.sets.length)}</b><span>${sdEsc(t('cc_sets_diffs', { n: sdFmt(d.diffs.length) }))}</span></div>
            <div class="cc-chips">
                <span><b>${d.avg.toFixed(2)}★</b>${sdEsc(t('sd_avg'))}</span><span><b>${d.hardestSr.toFixed(2)}★</b>${sdEsc(t('sd_max'))}</span>
                <span><b>${sdFmt(d.favs)}</b>${sdEsc(t('osu_fav'))}</span><span><b>${Math.round(d.totalSec / 3600)}h</b>${sdEsc(t('sd_playtime'))}</span>
            </div>
            ${ccStarBar(d)}
            ${ccModes(d)}
        </div>
        ${ccFoot()}</div>`;
}

function ccCardB(d) { // playlist
    const top = d.artists.slice(0, 5);
    const quad = top.slice(0, 4);
    return `<div class="cc cc--b">
        <div class="cc-b-bg" style="background-image:url('${ccCover(d.artistCover.get(top[0][0]))}')"></div>
        <div class="cc-b-art">${quad.map(([a]) => `<div style="background-image:url('${ccCover(d.artistCover.get(a), true)}')"></div>`).join('')}</div>
        <div class="cc-b-body">
            <div class="cc-b-kicker">COLLECTION</div>
            <div class="cc-b-title">${sdEsc(ccUser() ? t('cc_users_collection', { n: ccUser().username }) : t('cc_my_collection'))}</div>
            <div class="cc-b-meta">${sdEsc(t('cc_meta', { n: sdFmt(d.sets.length), h: Math.round(d.totalSec / 3600), a: d.avg.toFixed(2) }))}</div>
            <div class="cc-b-sub">${sdEsc(t('sd_top_artists'))}</div><ol class="cc-b-list">${top.map(([a, n], i) => `<li><span class="cc-b-n">${i + 1}</span><span class="cc-b-a">${sdEsc(a)}</span><span class="cc-b-c">${sdEsc(t('cc_n_sets', { n: sdFmt(n) }))}</span></li>`).join('')}</ol>
            ${ccModes(d)}
        </div>
        ${ccFoot()}</div>`;
}

function ccCardC(d) { // portrait trading card
    const sets = ccPickSets(d, 5);
    const top = Math.max(1, ...d.stars);
    return `<div class="cc cc--c">
        <div class="cc-c-frame">
            <div class="cc-c-hero" style="background-image:url('${ccCover(sets[0].beatmapset_id)}')"></div>
            ${ccWho(d)}
            <div class="cc-c-big"><b>${sdFmt(d.sets.length)}</b><span>${sdEsc(t('cc_sets'))}</span></div>
            <div class="cc-c-grid">
                <div><b>${d.avg.toFixed(2)}★</b><span>${sdEsc(t('sd_avg'))}</span></div>
                <div><b>${d.hardestSr.toFixed(2)}★</b><span>${sdEsc(t('sd_max'))}</span></div>
                <div><b>${sdFmt(d.favs)}</b><span>${sdEsc(t('osu_fav'))}</span></div>
                <div><b>${sdFmt(d.artists.length)}</b><span>${sdEsc(t('cc_artists'))}</span></div>
            </div>
            <div class="cc-c-sec">${sdEsc(t('stats_dashboard_stars_title'))}</div>
            <div class="cc-c-cols">${d.stars.map((n, i) => `<div><span style="height:${n / top * 100}%;background:${starRatingColor(i + 0.5)}"></span><i style="color:${starRatingColor(i + 0.5)}">${i === 10 ? '10+' : i}</i></div>`).join('')}</div>
            <div class="cc-c-sec">${sdEsc(t('stats_dashboard_modes_title'))}</div>
            ${ccModes(d)}
            <div class="cc-c-sec">${sdEsc(t('cc_recent'))}</div>
            <div class="cc-c-covers">${sets.map(s => `<div style="background-image:url('${ccCover(s.beatmapset_id)}')"><span>${sdEsc(s.title)}</span></div>`).join('')}</div>
        </div>
        ${ccFoot()}</div>`;
}

function ccBuild(style, d) {
    const el = document.createElement('div');
    el.className = 'cc-root';
    el.style.width = `${CC_W[style]}px`;
    el.style.height = `${CC_H[style]}px`;
    el.innerHTML = style === 'B' ? ccCardB(d) : style === 'C' ? ccCardC(d) : ccCardA(d);
    return el;
}

function ccWaitImages(el) {
    const urls = new Set();
    el.querySelectorAll('[style*="background-image"]').forEach(n => { const m = /url\('([^']+)'\)/.exec(n.getAttribute('style')); if (m) urls.add(m[1]); });
    el.querySelectorAll('img').forEach(i => urls.add(i.src));
    return Promise.all([...urls].map(u => new Promise(res => { const im = new Image(); im.onload = im.onerror = res; im.src = u; })));
}

/* ---------- preview modal ---------- */
function ccEnsureModal() {
    let m = document.getElementById('cc-modal');
    if (m) return m;
    m = document.createElement('div');
    m.id = 'cc-modal';
    m.className = 'pp-calc-modal-overlay';
    m.style.display = 'none';
    m.onclick = e => { if (e.target === m) ccClose(); };
    m.innerHTML = `<div class="pp-calc-modal cc-modal" role="dialog" aria-labelledby="cc-modal-title">
        <button class="pp-calc-close" aria-label="close" onclick="ccClose()">${icon('x')}</button>
        <h3 class="pp-calc-title" id="cc-modal-title">${sdEsc(t('cc_title'))}</h3>
        <div class="cc-pick" role="tablist">
            <button type="button" data-s="A" onclick="ccSetStyle('A')">${sdEsc(t('cc_style_a'))}</button>
            <button type="button" data-s="B" onclick="ccSetStyle('B')">${sdEsc(t('cc_style_b'))}</button>
            <button type="button" data-s="C" onclick="ccSetStyle('C')">${sdEsc(t('cc_style_c'))}</button>
        </div>
        <div class="cc-stage" id="cc-stage"></div>
        <div class="cc-actions"><button class="btn" id="cc-dl" onclick="ccDownload()">${icon('download')} ${sdEsc(t('cc_download'))}</button></div>
    </div>`;
    document.body.appendChild(m);
    return m;
}
function ccRenderPreview() {
    const stage = document.getElementById('cc-stage');
    const d = sdCompute();
    const card = ccBuild(ccStyle, d);
    stage.innerHTML = '';
    const holder = document.createElement('div');
    holder.className = 'cc-scale';
    holder.appendChild(card);
    stage.appendChild(holder);
    const fit = () => {
        const s = Math.min(stage.clientWidth / CC_W[ccStyle], (stage.clientHeight || 600) / CC_H[ccStyle], 1);
        card.style.transform = `scale(${s})`;
        holder.style.width = `${CC_W[ccStyle] * s}px`;
        holder.style.height = `${CC_H[ccStyle] * s}px`;
    };
    fit();
    requestAnimationFrame(fit);
    document.querySelectorAll('.cc-pick button').forEach(b => b.classList.toggle('on', b.dataset.s === ccStyle));
}
function ccSetStyle(s) { ccStyle = s; ccRenderPreview(); }
function ccClose() { const m = document.getElementById('cc-modal'); if (m) m.style.display = 'none'; }
async function ccDownload() {
    const btn = document.getElementById('cc-dl');
    btn.disabled = true;
    // drawn off-screen inside a holder, so the card itself keeps no position / transform
    const holder = document.createElement('div');
    holder.style.cssText = 'position:fixed;left:-99999px;top:0;';
    const card = ccBuild(ccStyle, sdCompute());
    ccForExport(card);
    holder.appendChild(card);
    document.body.appendChild(holder);
    try {
        await ccWaitImages(card);
        if (typeof htmlToImage === 'undefined') await ensureHtmlToImage();
        // includeQueryParams: every cover is the same /osu-cover path with a different ?id=, and html-to-image
        // otherwise caches images by path alone (all covers came out as the first one)
        const url = await htmlToImage.toPng(card, { pixelRatio: 2, includeQueryParams: true });
        const a = document.createElement('a');
        a.href = url;
        a.download = `hanabi-collection-${new Date().toISOString().slice(0, 10)}.png`;
        a.click();
        showShareToast(t('collection_card_done'));
    } catch (e) {
        console.error('collection card failed', e);
        showShareToast(t('collection_card_fail'));
    } finally {
        holder.remove();
        btn.disabled = false;
    }
}

window.downloadCollectionShareCard = function () {
    if (!sdCompute().sets.length) { showShareToast(t('osu_share_link_empty')); return; }
    document.getElementById('cc-modal')?.remove(); // rebuilt each time: labels follow the site language
    ccEnsureModal().style.display = 'flex';
    ccRenderPreview();
};
