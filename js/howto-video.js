/* ===== 使用手冊 → 影片教學 =====
   A player for the how-to clips (one per feature, recorded from the site
   itself): the video with its steps under it (each jumps to its moment)
   and the chapters beside it, like a YouTube playlist. The clips live in
   R2 and come through the worker (/howto-video/<lang>/…, replay-video.js
   serveHowto); index.json lists them: [{ name, title: { zh, en }, len,
   steps: [{ t, text: { zh, en } }] }]. Only English clips exist so far;
   other languages fall back to them and say so. */
const hvBase = () => window.HOWTO_VIDEO_BASE || '/howto-video';
let hvIndex = null;     // { lang, list }
let hvCur = 0;
let hvLoading = null;

const hvText = (o) => (o ? o[siteLang] || (siteLang === 'zh-Hans' && o.zh) || o.en || '' : '');
const hvTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

async function ensureHowtoVideos() {
    const box = document.getElementById('howto-video');
    if (!box) return;
    if (hvIndex) { renderHowtoVideo(); return; }
    if (!hvLoading) {
        box.innerHTML = `<p class="hv-note">${escHtml(t('gallery_loading'))}</p>`;
        hvLoading = (async () => {
            for (const lang of [...new Set([siteLang, 'en'])]) {
                try {
                    const r = await fetch(`${hvBase()}/${lang}/index.json`);
                    if (r.ok) { hvIndex = { lang, list: await r.json() }; return; }
                } catch { /* try the next */ }
            }
        })();
    }
    await hvLoading;
    if (!hvIndex) { box.innerHTML = `<p class="hv-note">${escHtml(t('howto_video_fail'))}</p>`; return; }
    renderHowtoVideo();
}

function renderHowtoVideo() {
    const box = document.getElementById('howto-video');
    if (!box || !hvIndex) return;
    const { lang, list } = hvIndex;
    const c = list[hvCur] || list[0];
    const src = (name, ext) => `${hvBase()}/${lang}/${name}.${ext}`;
    box.innerHTML = `<div class="hv-wrap">
        <div class="hv-main">
            <video id="hv-video" class="hv-video" controls playsinline preload="metadata" poster="${src(c.name, 'jpg')}" src="${src(c.name, 'mp4')}"></video>
            <div class="hv-info">
                <h3 class="hv-title"><span class="hv-count">${hvCur + 1} / ${list.length}</span>${escHtml(hvText(c.title))}</h3>
                ${lang !== siteLang && !/^en/.test(siteLang) ? `<p class="hv-note">${escHtml(t('howto_video_en_only'))}</p>` : ''}
                <ol class="hv-steps" aria-label="${escHtml(t('howto_video_steps'))}">${c.steps.map((s) => `<li><button type="button" onclick="hvSeek(${s.t})"><span>${hvTime(s.t)}</span>${escHtml(hvText(s.text))}</button></li>`).join('')}</ol>
            </div>
        </div>
        <ol class="hv-list" aria-label="${escHtml(t('howto_video_tab'))}">${list.map((x, i) => `<li><button type="button" class="hv-item${i === hvCur ? ' is-on' : ''}" onclick="hvPlay(${i})" aria-current="${i === hvCur}">
            <span class="hv-thumb"><img src="${src(x.name, 'jpg')}" alt="" loading="lazy"><small>${hvTime(x.len)}</small></span>
            <span class="hv-item-text"><b>${escHtml(hvText(x.title))}</b><small>${i + 1} / ${list.length}</small></span></button></li>`).join('')}</ol>
    </div>`;
    const v = document.getElementById('hv-video');
    // the next chapter plays when one ends
    v.addEventListener('ended', () => { if (hvCur < list.length - 1) hvPlay(hvCur + 1, true); });
    box.querySelector('.hv-item.is-on')?.scrollIntoView({ block: 'nearest' });
}

function hvPlay(i, autoplay = true) {
    if (!hvIndex) return;
    hvCur = Math.max(0, Math.min(hvIndex.list.length - 1, i));
    renderHowtoVideo();
    if (autoplay) document.getElementById('hv-video')?.play().catch(() => {});
}
function hvSeek(sec) {
    const v = document.getElementById('hv-video');
    if (!v) return;
    v.currentTime = sec;
    v.play().catch(() => {});
}
