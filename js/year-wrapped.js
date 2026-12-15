'use strict';
/* 收藏年度回顧, Wrapped style (2026-12): full-screen story slides with a
   progress bar, auto-advance, tap / arrow keys to move, hold to pause.
   Figures come from recapStats() (js/year-recap.js) plus a few counted here.

   Sound (user's choice 2026-12-10): osu!'s own 10-second preview of a song
   on each slide (b.ppy.sh/preview, the same previews the site already plays).
   In the desktop app the song comes from the visitor's own Songs folder
   instead, from the map's PreviewTime. Muted until the visitor presses 開始
   (browsers need a click before sound anyway); the mute button is kept.

   The last slide's card downloads as a 1080x1920 PNG; its covers are swapped
   to the /osu-cover proxy for that (ccForExport, js/collection-card.js). */

const YW_SLIDE_MS = 7000;
const YW_MUTE_KEY = 'yw_muted';
let yw = null; // { year, d, slides, i, t0, elapsed, paused, raf, started }

function ywCover(id, full) { return `https://assets.ppy.sh/beatmaps/${id}/covers/${full ? 'fullsize' : 'cover@2x'}.jpg`; }
function ywList(id) { return `https://assets.ppy.sh/beatmaps/${id}/covers/list@2x.jpg`; }
const ywE = s => escHtml(String(s == null ? '' : s));
const ywFmt = n => Number(n).toLocaleString(typeof recapLocale === 'function' ? recapLocale() : undefined);
const ywMaxSr = s => Math.max(0, ...(s.beatmaps || []).map(b => b.difficulty_rating || 0));
const ywLen = s => Math.max(0, ...(s.beatmaps || []).map(b => b.total_length || 0));

/* A title's font size (in cqw) so its longest word still fits on one line: Russian and German titles
   have long single words ("путешественник"); a bold Latin letter is about 0.62em wide. CJK text wraps
   anywhere, so only runs of Latin/Cyrillic letters count. */
function ywFitTitle(text, max, room) {
    const longest = Math.max(1, ...String(text).split(/[\s\u3000-\u9fff\uac00-\ud7af-]+/).map(w => w.length));
    return Math.min(max, room / (longest * 0.62)).toFixed(2);
}

/* ---------- figures ---------- */
function ywCompute(year) {
    const s = recapStats(recapAllSets(), year);
    const items = s.items;
    const sets = items.map(e => e.set);
    const stars = new Array(11).fill(0);
    sets.forEach(x => stars[Math.min(10, Math.floor(ywMaxSr(x)))]++);
    const hardest = items.slice().sort((a, b) => ywMaxSr(b.set) - ywMaxSr(a.set))[0];
    const byArtist = new Map();
    items.forEach(e => { const a = primaryArtist(e.set.artist); if (a) { const k = a.toLowerCase(); (byArtist.get(k) || byArtist.set(k, []).get(k)).push(e); } });
    const artists = s.artists.map(a => { const list = byArtist.get(a.key) || []; return { ...a, last: list[list.length - 1] }; });
    const langs = new Map();
    sets.forEach(x => { const id = x.language ? x.language.id : 0; langs.set(id, (langs.get(id) || 0) + 1); });
    const langList = [...langs.entries()].sort((a, b) => b[1] - a[1]);
    const modeCount = {}; items.forEach(e => { modeCount[e.mode] = (modeCount[e.mode] || 0) + 1; });
    const topModeKey = s.topMode ? s.topMode.key : 'standard';
    const inMonth = m => items.filter(e => e.when.getMonth() === m);
    const total = items.length;
    const hours = Math.round(sets.reduce((t, x) => t + ywLen(x), 0) / 360) / 10;
    // a title for the visitor's year: the first rule that fits
    const topShare = artists[0] ? artists[0].n / total : 0;
    const share = f => sets.filter(f).length / (total || 1);
    const genre = (...ids) => share(x => x.genre && ids.includes(x.genre.id));
    const bpms = sets.map(x => Math.max(0, ...(x.beatmaps || []).map(b => b.bpm || 0))).sort((a, b) => a - b);
    const medianBpm = bpms[Math.floor(bpms.length / 2)] || 0;
    const night = items.filter(e => e.when.getHours() < 5).length / (total || 1);
    const avgLen = sets.reduce((t, x) => t + ywLen(x), 0) / (total || 1);
    const bestDay = s.busiestDay ? s.busiestDay.n : 0;
    // the first rule that fits names the year; the most specific rules come first
    const rules = [
        [s.avgStars >= 6, { key: 'yw_p_hard' }],
        [total >= 30 && bestDay / total >= 0.25, { key: 'yw_p_burst', n: bestDay }],
        [artists[0] && topShare >= 0.12, { key: 'yw_p_artist', n: artists[0] && artists[0].label }],
        [topModeKey !== 'standard' && modeCount[topModeKey] / total >= 0.5, { key: `yw_p_${topModeKey}` }],
        [medianBpm >= 200, { key: 'yw_p_speed', n: Math.round(medianBpm) }],
        [night >= 0.35, { key: 'yw_p_night' }],
        [genre(3) >= 0.4, { key: 'yw_p_anime' }],
        [genre(2) >= 0.35, { key: 'yw_p_game' }],
        [genre(10) >= 0.4, { key: 'yw_p_edm' }],
        [genre(4, 11) >= 0.35, { key: 'yw_p_rock' }],
        [avgLen >= 240, { key: 'yw_p_marathon' }],
        [s.avgStars > 0 && s.avgStars < 3, { key: 'yw_p_chill' }],
        [langList.filter(([, n]) => n >= 2).length >= 6, { key: 'yw_p_world' }],
    ];
    const persona = (rules.find(r => r[0]) || [0, { key: 'yw_p_all' }])[1];
    return { ...s, total, sets, stars, hardest, artists, langList, modeCount, topModeKey, inMonth, hours, persona, avgLen };
}

/* ---------- sound ---------- */
const ywAudio = { el: null, id: null, muted: localStorage.getItem(YW_MUTE_KEY) === '1', desk: null };
// the song plays at the collection preview's volume (its slider, as the ear hears it)
function ywVolume() { return typeof osuPlaybackVolume === 'function' ? osuPlaybackVolume() : 0.25; }
function ywFade(el, to, ms, done) {
    const from = el.volume, t0 = performance.now();
    const step = now => { const k = Math.min(1, (now - t0) / ms); el.volume = from + (to - from) * k; if (k < 1) requestAnimationFrame(step); else if (done) done(); };
    requestAnimationFrame(step);
}
/* desktop app: the song from the visitor's own Songs folder, from the map's preview point */
async function ywDesktopSrc(setId) {
    const D = window.osuDesktop;
    if (!D) return null;
    try {
        if (!ywAudio.desk) ywAudio.desk = (await D.sets()) || [];
        const folder = ywAudio.desk.find(n => n.startsWith(`${setId} `) || n === String(setId));
        if (!folder) return null;
        const files = await D.files(folder);
        for (const f of files.filter(x => /\.osu$/i.test(x))) {
            const txt = await (await fetch(D.fileUrl(folder, f))).text();
            const a = /^AudioFilename:\s*(.+?)\s*$/m.exec(txt);
            if (!a) continue;
            const file = files.find(x => x.toLowerCase() === a[1].toLowerCase());
            if (!file) continue;
            const p = Number((/^PreviewTime:\s*(-?\d+)/m.exec(txt) || [])[1]);
            return { src: D.fileUrl(folder, file), at: p > 0 ? p / 1000 : null };
        }
    } catch { /* fall back to the preview */ }
    return null;
}
async function ywPlay(setId) {
    if (!yw || !yw.started || !setId || setId === ywAudio.id) return;
    ywAudio.id = setId;
    const old = ywAudio.el;
    if (old) ywFade(old, 0, 350, () => { old.pause(); old.src = ''; });
    const local = await ywDesktopSrc(setId);
    if (!yw || ywAudio.id !== setId) return;
    const el = new Audio(local ? local.src : `https://b.ppy.sh/preview/${setId}.mp3`);
    el.loop = true; el.volume = 0; el.muted = ywAudio.muted;
    ywAudio.el = el;
    if (local) el.addEventListener('loadedmetadata', () => { el.currentTime = local.at != null ? local.at : el.duration * 0.4; }, { once: true });
    if (yw.paused) return; // ywPause(false) starts it
    try { await el.play(); ywFade(el, ywVolume(), 600); } catch { /* blocked or missing: stay silent */ }
}
function ywStopSound() {
    const el = ywAudio.el;
    ywAudio.el = null; ywAudio.id = null;
    if (el) ywFade(el, 0, 300, () => { el.pause(); el.src = ''; });
}
function ywToggleMute() {
    ywAudio.muted = !ywAudio.muted;
    localStorage.setItem(YW_MUTE_KEY, ywAudio.muted ? '1' : '0');
    if (ywAudio.el) ywAudio.el.muted = ywAudio.muted;
    ywDrawMute();
}
function ywDrawMute() {
    const b = document.getElementById('yw-mute');
    if (b) { b.innerHTML = icon(ywAudio.muted ? 'volumeX' : 'volume2'); b.title = t(ywAudio.muted ? 'yw_unmute' : 'yw_mute'); }
}

/* ---------- slides: each { bg: [c1, c2], song, html, cover } ---------- */
function ywSlides(d) {
    const year = d.year;
    const user = typeof getLoggedInOsuUser === 'function' ? getLoggedInOsuUser() : null;
    const locale = recapLocale();
    const monthName = i => new Date(year, i, 1).toLocaleDateString(locale, { month: 'long' });
    const last = d.items[d.total - 1], first = d.items[0];
    const S = [];
    const bg = (a, b) => [a, b];
    const wall = d.items.slice(-18).reverse();

    S.push({ key: 'intro', bg: bg('#ff4f9a', '#6b2bd9'), song: last.set.beatmapset_id, hold: true, html: `
        <div class="yw-wall">${wall.map((e, i) => `<div style="--i:${i};background-image:url('${ywList(e.set.beatmapset_id)}')"></div>`).join('')}</div>
        <div class="yw-center">
            ${user ? `<div class="yw-in yw-avatar" style="--d:.1s"><img src="https://a.ppy.sh/${user.id}" alt=""><span class="yw-cflag" data-uid="${user.id}"></span></div>` : ''}
            <div class="yw-in yw-kicker" style="--d:.2s">osu! collection · wrapped</div>
            <div class="yw-name" style="--d:.3s">${[...(user ? user.username : 'Hanabi')].map((c, i) => `<span style="--k:${i}">${ywE(c)}</span>`).join('')}</div>
            <div class="yw-in yw-year" style="--d:.55s" data-y="${year}">${year}</div>
            <div class="yw-in yw-h" style="--d:.55s">${ywE(t('yw_intro'))}</div>
            <button class="yw-in yw-start" style="--d:.8s" onclick="event.stopPropagation(); ywStart()">${icon('play')} ${ywE(t('yw_start'))}</button>
        </div>` });

    let delta = '';
    if (d.prev > 0) { const pct = Math.round((d.total - d.prev) / d.prev * 100); delta = `<div class="yw-in yw-pill ${pct >= 0 ? 'up' : 'down'}" style="--d:1.9s">${ywE(t('recap_vs_last', { sign: pct >= 0 ? '+' : '', n: pct }))}</div>`; }
    S.push({ key: 'total', bg: bg('#1db7a0', '#1b3a8a'), song: first.set.beatmapset_id, html: `
        <div class="yw-center">
            <div class="yw-in yw-h" style="--d:.1s">${ywE(t('yw_total_pre', { year }))}</div>
            <div class="yw-in yw-mega" style="--d:.3s" data-count="${d.total}">0</div>
            <div class="yw-in yw-h" style="--d:.5s">${ywE(t('yw_total_post'))}</div>
            <div class="yw-in yw-sub" style="--d:1.4s">${ywE(t('yw_hours', { h: ywFmt(d.hours) }))}</div>
            ${delta}
            <div class="yw-in yw-firstsong" style="--d:2.4s"><span>${ywE(t('recap_first_song'))}</span>
                <div style="background-image:url('${ywCover(first.set.beatmapset_id)}')"><b>${ywE(first.set.title)}</b><i>${ywE(first.set.artist)}</i></div></div>
        </div>
        <div class="yw-in yw-marquee" style="--d:2.8s">${[0, 1].map(row => { const pick = d.items.filter((_, i) => i % 2 === row).slice(-14); return `<div class="yw-mq${row ? ' rev' : ''}"><div>${[...pick, ...pick].map(e => `<span style="background-image:url('${ywList(e.set.beatmapset_id)}')"></span>`).join('')}</div></div>`; }).join('')}</div>` });

    const maxM = Math.max(1, ...d.months);
    const bm = d.inMonth(d.busiestMonth);
    const monthSong = (bm[0] || last).set;
    S.push({ key: 'months', bg: bg('#ff8a3d', '#c2185b'), song: monthSong.beatmapset_id, bpm: Math.max(0, ...(monthSong.beatmaps || []).map(b => b.bpm || 0)), html: `
        <div class="yw-top">
            <div class="yw-in yw-h" style="--d:.1s">${ywE(t('yw_month_pre'))}</div>
            <div class="yw-in yw-big" style="--d:.3s">${ywE(monthName(d.busiestMonth))}</div>
            <div class="yw-in yw-sub" style="--d:.45s">${ywE(t('yw_month_n', { n: ywFmt(d.months[d.busiestMonth]) }))}</div>
        </div>
        <div class="yw-months">${d.months.map((n, i) => `<div class="${i === d.busiestMonth ? 'top' : ''}"><b>${n || ''}</b><span style="--h:${n / maxM};--d:${0.6 + i * 0.07}s"></span><i>${i + 1}</i></div>`).join('')}</div>
        ${d.busiestDay ? `<div class="yw-in yw-sub yw-foot" style="--d:1.8s">${ywE(t('yw_best_day', { day: d.busiestDay.when.toLocaleDateString(locale, { month: 'long', day: 'numeric' }), n: ywFmt(d.busiestDay.n) }))}</div>` : ''}` });

    if (d.artists.length) {
        const a = d.artists;
        S.push({ key: 'artists', bg: bg('#7c3aed', '#0f766e'), song: (a[0].last || last).set.beatmapset_id, ms: 9000, html: `
            <div class="yw-top"><div class="yw-in yw-h" style="--d:.1s">${ywE(t('yw_artists'))}</div></div>
            <div class="yw-artists">${a.map((x, i) => `<div class="yw-artist${i === 0 ? ' one' : ''}" style="--d:${0.5 + (a.length - 1 - i) * 0.8}s">
                <span class="yw-rank r${i + 1}">${i + 1}</span>
                <div class="yw-art" style="background-image:url('${ywList((x.last || last).set.beatmapset_id)}')"></div>
                <div class="yw-aname"><b>${ywE(x.label)}</b><i>${ywE(t('recap_songs', { n: ywFmt(x.n) }))}</i></div></div>`).join('')}</div>
            <div class="yw-confetti" style="--d:${0.5 + (a.length - 1) * 0.8}s">${Array.from({ length: 28 }, (_, i) => `<i style="--x:${(i * 37) % 100}%;--r:${(i * 53) % 360}deg;--c:${['#ff66aa', '#ffd23f', '#3ddc97', '#4fc3ff', '#b388ff'][i % 5]};--k:${(i % 7) * 0.08}s"></i>`).join('')}</div>` });
    }

    const mk = d.topModeKey, mn = d.modeCount[mk] || 0, pct = Math.round(mn / d.total * 100);
    const modeSet = d.items.filter(e => e.mode === mk).pop() || last;
    S.push({ key: 'mode', bg: bg(SD_MODE_COLORS[mk], '#140f1a'), song: modeSet.set.beatmapset_id, html: `
        <div class="yw-top yw-mode-head">
            <div class="yw-in yw-h" style="--d:.1s">${ywE(t('yw_mode_pre'))}</div>
        </div>
        <div class="yw-center yw-mode-foot">
            <div class="yw-ring yw-in" style="--d:.3s;--p:${pct};--c:${SD_MODE_COLORS[mk]}"><span>${modeIconSvg(mk, '#fff')}</span></div>
            <div class="yw-in yw-big" style="--d:.6s">${ywE(OSU_MODE_LABELS[OSU_MODES.indexOf(mk)])}</div>
            <div class="yw-in yw-sub" style="--d:.8s">${ywE(t('yw_mode_n', { p: pct, n: ywFmt(mn) }))}</div>
            <div class="yw-modes yw-in" style="--d:1.2s">${OSU_MODES.filter(m => d.modeCount[m]).map(m => `<span style="flex:${d.modeCount[m]};background:${SD_MODE_COLORS[m]}"></span>`).join('')}</div>
        </div>` });

    const maxS = Math.max(1, ...d.stars), h = d.hardest;
    S.push({ key: 'stars', bg: bg('#3b1f6e', '#0b0a1f'), song: h.set.beatmapset_id, html: `
        <div class="yw-top">
            <div class="yw-in yw-h" style="--d:.1s">${ywE(t('yw_stars_pre'))}</div>
            <div class="yw-in yw-big" style="--d:.3s">${d.avgStars.toFixed(2)}★</div>
        </div>
        <div class="yw-stars">${d.stars.map((n, i) => `<div><span style="--h:${n / maxS};--d:${0.5 + i * 0.08}s;background:${starRatingColor(i + 0.5)}"></span><i style="color:${starRatingColor(i + 0.5)}">${i === 10 ? '10+' : i}</i></div>`).join('')}</div>
        <div class="yw-in yw-hard" style="--d:1.7s"><span>${ywE(t('yw_hardest'))}</span>
            <div style="background-image:url('${ywCover(h.set.beatmapset_id)}')"><b>${ywE(h.set.title)}</b><i>${ywE(h.set.artist)}</i><em style="background:${starRatingColor(ywMaxSr(h.set))}">${ywMaxSr(h.set).toFixed(2)}★</em></div></div>` });

    const lt = d.langList.slice(0, 5);
    S.push({ key: 'langs', bg: bg('#0ea5e9', '#312e81'), html: `
        <div class="yw-top"><div class="yw-in yw-h" style="--d:.1s">${ywE(t('yw_langs', { n: d.langList.length }))}</div></div>
        <div class="yw-langs">${lt.map(([id, n], i) => `<div class="yw-in" style="--d:${0.4 + i * 0.25}s">${osuLangFlagHtml(id, 'yw-flag')}<b>${ywE(osuLangName({ language: { id } }) || t('lang_unknown'))}</b><span><i style="--w:${n / d.total};--d:${0.6 + i * 0.25}s"></i></span><em>${Math.round(n / d.total * 100)}%</em></div>`).join('')}</div>` });

    const p = d.persona;
    const pSet = d.topRated || (d.artists[0] && d.artists[0].last) || last;
    S.push({ key: 'persona', bg: bg('#ff3d7f', '#ffb100'), song: pSet.set.beatmapset_id, html: `
        <div class="yw-center">
            <div class="yw-in yw-h" style="--d:.1s">${ywE(t('yw_persona_pre'))}</div>
            <div class="yw-in yw-persona" style="--d:.6s;font-size:${ywFitTitle(t(p.key, { n: p.n || '' }), 12, 70)}cqw">${ywE(t(p.key, { n: p.n || '' }))}</div>
            <div class="yw-in yw-sub" style="--d:1.2s">${ywE(t(`${p.key}_why`, { n: p.n || '', a: d.avgStars.toFixed(2), m: Math.round(d.avgLen / 60) }))}</div>
        </div>` });

    S.push({ key: 'summary', bg: bg('#1b1320', '#3a1630'), song: (d.artists[0] && d.artists[0].last || last).set.beatmapset_id, hold: true, html: `
        <div class="yw-sumwrap">${ywSummaryCard(d, user)}</div>
        <div class="yw-actions">
            <button class="yw-btn" onclick="event.stopPropagation(); ywDownload()">${icon('download')} ${ywE(t('recap_download'))}</button>
            <button class="yw-btn ghost" onclick="event.stopPropagation(); ywGo(0, true)">${icon('repeat')} ${ywE(t('yw_again'))}</button>
        </div>` });
    return S;
}

function ywSummaryCard(d, user) {
    const a0 = d.artists[0];
    const heroId = (a0 && a0.last ? a0.last : d.items[d.total - 1]).set.beatmapset_id;
    const mk = d.topModeKey;
    return `<div class="yw-sum">
        <div class="yw-sum-hero" style="background-image:url('${ywCover(heroId, true)}')"></div>
        <div class="yw-sum-body">
            <div class="yw-sum-k">${ywE(user ? user.username : 'Hanabi')} · ${d.year}</div>
            <div class="yw-sum-p" style="font-size:${ywFitTitle(t(d.persona.key, { n: d.persona.n || '' }), 8, 84)}cqw">${ywE(t(d.persona.key, { n: d.persona.n || '' }))}</div>
            <div class="yw-sum-grid">
                <div><b>${ywFmt(d.total)}</b><span>${ywE(t('yw_sum_sets'))}</span></div>
                <div><b>${ywFmt(d.hours)}h</b><span>${ywE(t('yw_sum_hours'))}</span></div>
                <div><b>${d.avgStars.toFixed(2)}★</b><span>${ywE(t('recap_avg_stars'))}</span></div>
                <div><b><span style="color:${SD_MODE_COLORS[mk]}">${modeIconSvg(mk)}</span> ${ywE(OSU_MODE_LABELS[OSU_MODES.indexOf(mk)])}</b><span>${ywE(t('recap_top_mode'))}</span></div>
            </div>
            ${d.artists.length ? `<div class="yw-sum-sec">${ywE(t('recap_top_artists'))}</div>
            <ol class="yw-sum-list">${d.artists.slice(0, 3).map(x => `<li><b>${ywE(x.label)}</b><i>${ywFmt(x.n)}</i></li>`).join('')}</ol>` : ''}
            <div class="yw-sum-sec">${ywE(t('recap_by_month'))}</div>
            <div class="yw-sum-months">${d.months.map((n, i) => `<div class="${i === d.busiestMonth ? 'top' : ''}"><span style="height:${Math.max(n ? 4 : 0, n / Math.max(1, ...d.months) * 100)}%"></span><i>${i + 1}</i></div>`).join('')}</div>
        </div>
        <div class="yw-sum-foot"><span>Hanabi</span><span>${ywE(location.host)}</span></div>
    </div>`;
}

/* ---------- moving backgrounds: one motif per slide, drawn in CSS (css/year-wrapped.css) ----------
   Positions come from the index (no Math.random) so a slide looks the same each time. */
const ywN = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
const ywP = (i, a, b) => ((i * a + b) % 100); // spread 0..99
function ywDeco(key, d, sl) {
    const blobs = `<i class="yw-blob a"></i><i class="yw-blob b"></i>`;
    let m = '';
    if (key === 'total') m = ywN(16, i => `<b class="yw-note" style="left:${ywP(i, 29, 5)}%;--k:${(i * 0.61) % 7}s;--s:${0.7 + (i % 4) * 0.25}">${'♪♫♬♩'[i % 4]}</b>`);
    else if (key === 'months') {
        // the same BPM-driven equalizer as the collection's preview button, filling the background
        const beat = typeof osuPreviewBeatSeconds === 'function' ? osuPreviewBeatSeconds(sl && sl.bpm) : 0.4;
        m = `<b class="yw-eq" style="--beat-s:${beat.toFixed(3)}s">${ywN(36, i => `<i style="--h:${(0.25 + 0.75 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.6))).toFixed(2)};--m:${[2, 2.625, 1.75, 3.25, 2.25, 3.5, 2.125, 2.75, 2.375][i % 9]};--o:${(-(i * 0.37) % 3).toFixed(2)}"></i>`)}</b>`;
    }
    else if (key === 'artists') m = '<b class="yw-curtain l"></b><b class="yw-curtain r"></b><b class="yw-valance"></b><b class="yw-gold-spot"></b>'
        + `<b class="yw-trophy">${icon('trophy')}</b>`
        + ywN(26, i => `<b class="yw-glitter" style="left:${ywP(i, 37, 4)}%;--k:${(i * 0.41) % 6}s;--s:${0.6 + (i % 3) * 0.3}"></b>`);
    else if (key === 'mode') m = `<canvas class="yw-fx" data-fx="play" data-mode="${d.topModeKey}"></canvas><b class="yw-scrim"></b>`;
    else if (key === 'stars') m = ywN(40, i => `<b class="yw-tw" style="left:${ywP(i, 37, 3)}%;top:${ywP(i, 59, 11)}%;--k:${(i * 0.23) % 3}s;--z:${1 + (i % 3)}"></b>`) + '<b class="yw-shoot"></b><b class="yw-shoot two"></b>';
    else if (key === 'langs') {
        const cc = d.langList.map(([id]) => (typeof OSU_LANG_CC !== 'undefined' ? OSU_LANG_CC[id] : '')).filter(Boolean);
        m = `<canvas class="yw-fx" data-fx="globe" data-pins="${cc.join(',')}"></canvas>`;
    }
    else if (key === 'persona') m = ywPersonaFloat(d);
    else if (key === 'summary') m = ywN(12, i => `<b class="yw-bokeh" style="left:${ywP(i, 37, 5)}%;top:${ywP(i, 53, 9)}%;--k:${(i * 0.7) % 6}s;--z:${6 + (i % 4) * 5}cqw"></b>`);
    return `<div class="yw-deco">${blobs}${m}</div>`;
}

/* what floats behind the title: things that title is about */
function ywPersonaFloat(d) {
    const p = d.persona.key;
    const card = (html, i, n) => `<b class="yw-float" style="left:${ywP(i, 41, 6)}%;--k:${-(i * 1.3) % 12}s;--r:${(i % 5 - 2) * 6}deg;--s:${0.75 + (i % 3) * 0.2}">${html}</b>`;
    const covers = list => list.slice(0, 12).map((e, i) => card(`<span class="yw-fcover" style="background-image:url('${ywList(e.set.beatmapset_id)}')"></span>`, i)).join('');
    const pick = f => d.items.filter(f);
    if (p === 'yw_p_world') return d.langList.slice(0, 10).map(([id], i) => card(osuLangFlagHtml(id, 'yw-fflag'), i)).join('');
    if (p === 'yw_p_night') return ywN(10, i => card(i % 3 ? '<span class="yw-fstar">✦</span>' : '<span class="yw-fmoon"></span>', i));
    if (p === 'yw_p_hard') return ywN(10, i => card(`<span class="yw-fsr" style="background:${starRatingColor(6 + (i % 4))}">${(6 + (i % 4) + (i % 3) * 0.33).toFixed(2)}★</span>`, i));
    if (p === 'yw_p_speed') return ywN(10, i => card(`<span class="yw-fsr bpm">${200 + (i * 17) % 120} BPM</span>`, i));
    if (/^yw_p_(taiko|catch|mania)$/.test(p)) { const mk = p.slice(5); return ywN(10, i => card(`<span class="yw-fmode" style="color:${SD_MODE_COLORS[mk]}">${modeIconSvg(mk)}</span>`, i)); }
    if (p === 'yw_p_artist') return covers(pick(e => (primaryArtist(e.set.artist) || '').toLowerCase() === (d.persona.n || '').toLowerCase()).reverse());
    const genres = { yw_p_anime: [3], yw_p_game: [2], yw_p_edm: [10], yw_p_rock: [4, 11] };
    if (genres[p]) return covers(pick(e => e.set.genre && genres[p].includes(e.set.genre.id)).reverse());
    if (p === 'yw_p_burst' && d.busiestDay) { const day = d.busiestDay.when.toDateString(); return covers(pick(e => e.when.toDateString() === day)); }
    return covers(d.items.slice().reverse());
}

/* the visitor's country flag on the intro avatar (osu! login stores no country) */
async function ywFlag(el) {
    const f = el.querySelector('.yw-cflag');
    if (!f) return;
    const uid = f.dataset.uid, key = `yw_cc_${uid}`;
    let cc = sessionStorage.getItem(key);
    if (!cc) {
        try { const r = await fetch(`/.netlify/functions/osu?u=${encodeURIComponent(uid)}&type=id`); const j = await r.json(); cc = (j && j[0] && j[0].country) || ''; } catch { cc = ''; }
        if (cc) sessionStorage.setItem(key, cc);
    }
    if (cc && /^[A-Za-z]{2}$/.test(cc)) f.innerHTML = `<img src="https://flagcdn.com/${cc.toLowerCase()}.svg" alt="${ywE(cc)}">`;
}

/* ---------- player ---------- */
function ywEnsure() {
    let el = document.getElementById('yw');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'yw';
    el.innerHTML = `<div class="yw-backdrop"></div>
        <div class="yw-story" id="yw-story">
            <div class="yw-bars" id="yw-bars"></div>
            <div class="yw-bar-row">
                <select id="yw-year" onchange="ywOpen(Number(this.value))" onclick="event.stopPropagation()" aria-label="${ywE(t('recap_year_label'))}"></select>
                <span class="yw-spacer"></span>
                <button id="yw-mute" class="yw-ic" onclick="event.stopPropagation(); ywToggleMute()"></button>
                <button class="yw-ic" onclick="event.stopPropagation(); ywClose()" aria-label="close">${icon('x')}</button>
            </div>
            <div class="yw-slides" id="yw-slides"></div>
            <div class="yw-paused-badge">${icon('pause')}</div>
        </div>`;
    document.body.appendChild(el);
    const story = el.querySelector('#yw-story');
    let downAt = 0, holdT = null;
    story.addEventListener('pointerdown', e => {
        if (e.target.closest('button,select,a')) return;
        downAt = performance.now();
        holdT = setTimeout(() => ywPause(true), 220);
    });
    window.addEventListener('pointerup', e => {
        if (!downAt) return;
        clearTimeout(holdT);
        const held = performance.now() - downAt;
        downAt = 0;
        if (held >= 220 || (yw && yw.paused)) { ywPause(false); return; }
        const r = story.getBoundingClientRect();
        if (!yw.started) { ywStart(); return; }
        ywGo(yw.i + (e.clientX - r.left < r.width * 0.33 ? -1 : 1));
    });
    window.addEventListener('pointercancel', () => { if (!downAt) return; clearTimeout(holdT); downAt = 0; ywPause(false); });
    window.addEventListener('blur', () => { if (downAt) { clearTimeout(holdT); downAt = 0; } });
    el.querySelector('.yw-backdrop').addEventListener('click', () => ywClose());
    document.addEventListener('keydown', e => {
        if (!yw || el.style.display === 'none') return;
        if (e.key === 'Escape') ywClose();
        else if (e.key === 'ArrowRight') { if (!yw.started) ywStart(); else ywGo(yw.i + 1); }
        else if (e.key === 'ArrowLeft') ywGo(yw.i - 1);
        else if (e.key === ' ') { e.preventDefault(); if (!yw.started) ywStart(); else ywPause(!yw.paused); }
    });
    document.addEventListener('visibilitychange', () => {
        if (!yw || el.style.display === 'none') return;
        if (document.hidden) { if (!yw.paused) { ywPause(true); yw.hiddenPause = true; } }
        else if (yw.hiddenPause) { yw.hiddenPause = false; ywPause(false); }
    });
    return el;
}

function ywOpen(year) {
    const all = recapAllSets();
    const years = [...new Set(all.map(e => e.when.getFullYear()))].sort((a, b) => b - a);
    if (!years.length) { showShareToast(t('osu_empty_collection')); return; }
    if (!years.includes(year)) year = years.includes(new Date().getFullYear()) ? new Date().getFullYear() : years[0];
    const el = ywEnsure();
    const sel = el.querySelector('#yw-year');
    sel.innerHTML = years.map(y => `<option value="${y}">${y}</option>`).join('');
    sel.value = String(year);
    ywDrawMute();
    const d = ywCompute(year);
    const started = !!(yw && yw.started);
    cancelAnimationFrame(yw && yw.raf);
    yw = { year, d, slides: ywSlides(d), i: 0, elapsed: 0, paused: false, started, raf: 0 };
    el.querySelector('#yw-bars').innerHTML = yw.slides.map(() => '<span><i></i></span>').join('');
    el.querySelector('#yw-slides').innerHTML = yw.slides.map((s, i) => `<section class="yw-slide yw-s-${s.key}" data-i="${i}" style="--c1:${s.bg[0]};--c2:${s.bg[1]}">${ywDeco(s.key, d, s)}${s.html}</section>`).join('');
    ywFlag(el);
    if (typeof ywfxPreload === 'function') ywfxPreload(d.topModeKey);
    el.style.display = 'block';
    el.classList.remove('paused'); // a pause held when the story was last closed must not carry over
    document.documentElement.classList.add('yw-open');
    ywGo(started ? 1 : 0, true);
    yw.raf = requestAnimationFrame(ywTick);
}

function ywStart() {
    if (!yw) return;
    yw.started = true;
    ywGo(1);
}

function ywGo(i, force) {
    if (!yw) return;
    if (i < 0) i = 0;
    if (i >= yw.slides.length) i = yw.slides.length - 1;
    if (i === yw.i && !force) return;
    if (i > 0 && !yw.started) yw.started = true;
    yw.i = i; yw.elapsed = 0; yw.t0 = performance.now();
    if (yw.paused) ywPause(false); // moving on (tap, arrow, 開始) always plays: a pause never strands the story
    const el = document.getElementById('yw');
    el.querySelectorAll('.yw-slide').forEach(s => {
        const n = Number(s.dataset.i);
        s.classList.toggle('on', n === i);
        if (n === i) { s.classList.remove('play'); void s.offsetWidth; s.classList.add('play'); ywCountUp(s); if (typeof ywfxStart === 'function') ywfxStart(s); }
    });
    el.querySelectorAll('#yw-bars i').forEach((b, n) => { b.style.width = n < i ? '100%' : '0%'; });
    const sl = yw.slides[i];
    if (sl.song) ywPlay(sl.song);
}

function ywCountUp(slide) {
    slide.querySelectorAll('[data-count]').forEach(n => {
        const to = Number(n.dataset.count), t0 = performance.now() + 300, dur = 1100;
        const step = now => {
            if (!slide.classList.contains('on')) return;
            const k = Math.max(0, Math.min(1, (now - t0) / dur));
            n.textContent = ywFmt(Math.round(to * (1 - Math.pow(1 - k, 3))));
            if (k < 1) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
    });
}

function ywTick(now) {
    if (!yw) return;
    yw.raf = requestAnimationFrame(ywTick);
    const sl = yw.slides[yw.i];
    if (yw.paused) { yw.t0 = now - yw.elapsed; return; }
    if (sl.hold && (yw.i > 0 || !yw.started)) { const b = document.querySelectorAll('#yw-bars i')[yw.i]; if (b) b.style.width = yw.i > 0 ? '100%' : '0%'; return; }
    yw.elapsed = now - yw.t0;
    const ms = sl.ms || YW_SLIDE_MS;
    const b = document.querySelectorAll('#yw-bars i')[yw.i];
    if (b) b.style.width = `${Math.min(100, yw.elapsed / ms * 100)}%`;
    if (yw.elapsed >= ms) ywGo(yw.i + 1);
}

function ywPause(on) {
    if (!yw) return;
    yw.paused = on;
    document.getElementById('yw').classList.toggle('paused', on);
    if (ywAudio.el) { if (on) ywAudio.el.pause(); else { ywAudio.el.play().then(() => ywFade(ywAudio.el, ywVolume(), 300)).catch(() => {}); } }
}

function ywClose() {
    const el = document.getElementById('yw');
    if (el) { el.style.display = 'none'; el.classList.remove('paused'); }
    document.documentElement.classList.remove('yw-open');
    ywStopSound();
    if (yw) { cancelAnimationFrame(yw.raf); yw.started = false; yw.paused = false; }
}

async function ywDownload() {
    if (!yw) return;
    const holder = document.createElement('div');
    holder.style.cssText = 'position:fixed;left:-99999px;top:0;';
    holder.innerHTML = `<div class="yw-export">${ywSummaryCard(yw.d, typeof getLoggedInOsuUser === 'function' ? getLoggedInOsuUser() : null)}</div>`;
    const card = holder.firstElementChild;
    if (typeof ccForExport === 'function') ccForExport(card);
    document.body.appendChild(holder);
    try {
        if (typeof ccWaitImages === 'function') await ccWaitImages(card);
        if (typeof htmlToImage === 'undefined') await ensureHtmlToImage();
        const url = await htmlToImage.toPng(card, { pixelRatio: 2, includeQueryParams: true });
        const a = document.createElement('a');
        a.href = url;
        a.download = `hanabi-${yw.year}-recap.png`;
        a.click();
        showShareToast(t('recap_download_done'));
    } catch (e) {
        console.error('recap card failed', e);
        showShareToast(t('recap_download_fail'));
    } finally { holder.remove(); }
}

window.openYearRecapModal = function () { ywOpen(new Date().getFullYear()); };
window.closeYearRecapModal = ywClose;
