/* ===== 使用手冊 → 影片教學 =====
   One video of the whole site, recorded from the site itself and played start
   to end, with chapters like YouTube's: the list beside it jumps to a feature,
   the chapter playing is lit, and under the video its steps (each jumps to
   its moment). The video lives in R2 and comes through the worker
   (/howto-video/<lang>/…, replay-video.js serveHowto); index.json:
   { video, len, chapters: [{ name, title: { zh, en }, t, len, steps: [{ t, text: { zh, en } }] }] }.
   Only English exists so far; other languages use it and say so. */
const hvBase = () => window.HOWTO_VIDEO_BASE || '/howto-video';
let hvIndex = null;     // { lang, video, chapters }
let hvCur = -1;
let hvLoading = null;

const hvText = (o) => (o ? o[siteLang] || (siteLang === 'zh-Hans' && o.zh) || o.en || '' : '');
const hvTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

async function ensureHowtoVideos() {
    const box = document.getElementById('howto-video');
    if (!box) return;
    if (hvIndex) { if (!document.getElementById('hv-video')) renderHowtoVideo(); return; }
    if (!hvLoading) {
        box.innerHTML = `<p class="hv-note">${escHtml(t('gallery_loading'))}</p>`;
        hvLoading = (async () => {
            for (const lang of [...new Set([siteLang, 'en'])]) {
                try {
                    const r = await fetch(`${hvBase()}/${lang}/index.json`);
                    if (r.ok) { const j = await r.json(); if (j && j.chapters) { hvIndex = { lang, ...j }; return; } }
                } catch { /* try the next */ }
            }
        })();
    }
    await hvLoading;
    if (!hvIndex) { box.innerHTML = `<p class="hv-note">${escHtml(t('howto_video_fail'))}</p>`; return; }
    renderHowtoVideo();
}

const hvChapterAt = (sec) => { let k = 0; hvIndex.chapters.forEach((c, i) => { if (c.t <= sec + 0.05) k = i; }); return k; };

function renderHowtoVideo() {
    const box = document.getElementById('howto-video');
    if (!box || !hvIndex) return;
    const { lang, chapters } = hvIndex;
    const file = (name) => `${hvBase()}/${lang}/${name}`;
    const old = document.getElementById('hv-video');
    const keep = old ? { t: old.currentTime, playing: !old.paused } : null;
    box.innerHTML = `<div class="hv-wrap">
        <div class="hv-main">
            <video id="hv-video" class="hv-video" controls playsinline preload="metadata" poster="${file(`${chapters[0].name}.jpg`)}" src="${file(hvIndex.video)}"></video>
            <div class="hv-info" id="hv-info"></div>
        </div>
        <ol class="hv-list" aria-label="${escHtml(t('howto_video_tab'))}">${chapters.map((c, i) => `<li><button type="button" class="hv-item" data-i="${i}" onclick="hvSeek(${c.t})">
            <span class="hv-thumb"><img src="${file(`${c.name}.jpg`)}" alt="" loading="lazy"><small>${hvTime(c.t)}</small></span>
            <span class="hv-item-text"><b>${escHtml(hvText(c.title))}</b><small>${i + 1} / ${chapters.length} · ${hvTime(c.len)}</small></span></button></li>`).join('')}</ol>
    </div>`;
    const v = document.getElementById('hv-video');
    hvCur = -1;
    v.addEventListener('timeupdate', () => hvShowChapter(hvChapterAt(v.currentTime)));
    v.addEventListener('seeked', () => hvShowChapter(hvChapterAt(v.currentTime)));
    if (keep) { v.currentTime = keep.t; if (keep.playing) v.play().catch(() => {}); }
    hvShowChapter(hvChapterAt(keep ? keep.t : 0), true);
}

// the chapter playing: lit in the list, its title and steps under the video
function hvShowChapter(i, force) {
    if (!hvIndex || (i === hvCur && !force)) return;
    hvCur = i;
    const c = hvIndex.chapters[i];
    const info = document.getElementById('hv-info');
    if (info) {
        info.innerHTML = `<h3 class="hv-title"><span class="hv-count">${i + 1} / ${hvIndex.chapters.length}</span>${escHtml(hvText(c.title))}</h3>
            ${hvIndex.lang !== siteLang && !/^en/.test(siteLang) ? `<p class="hv-note">${escHtml(t('howto_video_en_only'))}</p>` : ''}
            <ol class="hv-steps" aria-label="${escHtml(t('howto_video_steps'))}">${c.steps.map((s) => `<li><button type="button" onclick="hvSeek(${s.t})"><span>${hvTime(s.t)}</span>${escHtml(hvText(s.text))}</button></li>`).join('')}</ol>`;
    }
    document.querySelectorAll('#howto-video .hv-item').forEach((b) => {
        const on = Number(b.dataset.i) === i;
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-current', String(on));
        if (on) b.scrollIntoView({ block: 'nearest' });
    });
}

function hvSeek(sec) {
    const v = document.getElementById('hv-video');
    if (!v) return;
    v.currentTime = sec;
    v.play().catch(() => {});
}
