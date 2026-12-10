'use strict';
/* ===== 收藏統計儀表板 (2026-12 redesign) =====
   Replaces the old grid of eight same-pink Chart.js boxes + achievements.
   Everything is computed from the collection in localStorage (no network,
   except cover images). Charts are plain HTML/CSS (crisp, themeable, hover
   via title -> js/tooltip.js); only the growth line uses Chart.js.

   Colour jobs (dataviz method):
   - star buckets: osu!'s own star-rating colours (semantic heat, the scale
     every player already knows), via starRatingColor().
   - modes: 4 categorical hues, validated on the modal surface #241f23
     (validate_palette.js: all checks pass), always with icon + name.
   - ranked lists (language, genre, mappers, BPM, length): one hue.
   - growth / calendar: one pink, light -> dark.

   Layout (user's pick 2026-12-10, "A"): KPI row + a 12-column bento grid,
   all on one 1920x1080 screen. */

const SD_MODE_COLORS = { standard: '#e24d8b', taiko: '#338ced', catch: '#00a888', mania: '#d28e05' };
const SD_MODE_NAMES = { standard: 'osu!', taiko: 'Taiko', catch: 'Catch', mania: 'Mania' };
let sdCharts = [];

function sdEsc(s) { return typeof escHtml === 'function' ? escHtml(s) : String(s); }
function sdFmt(n) { return Number(n).toLocaleString(); }
function sdCover(id, kind = 'card') { return `https://assets.ppy.sh/beatmaps/${id}/covers/${kind}@2x.jpg`; }
function sdTime(sec) { sec = Math.round(sec || 0); return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`; }

/* One pass over the collection -> every figure the layouts need. */
function sdCompute() {
    const col = getOsuCollection();
    const seen = new Set();
    const sets = [];
    for (const m of OSU_MODES) for (const s of col[m] || []) {
        if (seen.has(s.beatmapset_id)) continue;
        seen.add(s.beatmapset_id);
        sets.push({ ...s, __mode: m });
    }
    const diffs = sets.flatMap(s => (s.beatmaps || []).map(b => ({ ...b, set: s })));
    const max = s => Math.max(0, ...(s.beatmaps || []).map(b => b.difficulty_rating || 0));
    const tally = (arr, key) => { const m = new Map(); arr.forEach(x => { const k = key(x); if (k != null && k !== '') m.set(k, (m.get(k) || 0) + 1); }); return [...m.entries()].sort((a, b) => b[1] - a[1]); };

    const modes = OSU_MODES.map(m => [m, (col[m] || []).length]);
    const stars = new Array(11).fill(0); // 0-1 ... 9-10, 10+
    sets.forEach(s => { stars[Math.min(10, Math.floor(max(s)))]++; });
    const langs = tally(sets, s => (s.language && s.language.id) || 'unknown');
    const genres = tally(sets, s => (s.genre && s.genre.id) || 'unknown');
    const mappers = tally(sets, s => s.creator);
    const artists = tally(sets, s => primaryArtist(s.artist));
    const artistCover = new Map();
    sets.forEach(s => { const a = primaryArtist(s.artist); if (!artistCover.has(a)) artistCover.set(a, s.beatmapset_id); });

    const bpmEdges = [120, 150, 170, 190, 210, 240];
    const bpmLabels = ['<120', '120', '150', '170', '190', '210', '240+'];
    const bpm = new Array(bpmLabels.length).fill(0);
    sets.forEach(s => { const v = Math.max(0, ...(s.beatmaps || []).map(b => b.bpm || 0)); let i = bpmEdges.findIndex(e => v < e); if (i < 0) i = bpmLabels.length - 1; bpm[i]++; });
    const lenEdges = [90, 150, 210, 300];
    const lenLabels = ['<1:30', '1:30', '2:30', '3:30', '5:00+'];
    const len = new Array(lenLabels.length).fill(0);
    sets.forEach(s => { const v = Math.max(0, ...(s.beatmaps || []).map(b => b.total_length || 0)); let i = lenEdges.findIndex(e => v < e); if (i < 0) i = lenLabels.length - 1; len[i]++; });

    const dated = sets.filter(s => s.addedAt).sort((a, b) => a.addedAt.localeCompare(b.addedAt));
    const byDay = new Map();
    dated.forEach(s => { const d = s.addedAt.slice(0, 10); byDay.set(d, (byDay.get(d) || 0) + 1); });
    const bestDay = [...byDay.entries()].sort((a, b) => b[1] - a[1])[0] || null;

    const hardest = sets.slice().sort((a, b) => max(b) - max(a))[0];
    const longest = diffs.slice().sort((a, b) => (b.total_length || 0) - (a.total_length || 0))[0];
    const fastest = diffs.slice().sort((a, b) => (b.bpm || 0) - (a.bpm || 0))[0];
    const newest = dated[dated.length - 1] || sets[0];
    const totalSec = sets.reduce((t, s) => t + Math.max(0, ...(s.beatmaps || []).map(b => b.total_length || 0)), 0);
    const avg = sets.length ? sets.reduce((t, s) => t + max(s), 0) / sets.length : 0;

    return {
        sets, diffs, modes, stars, langs, genres, mappers, artists, artistCover, bpm, bpmLabels, len, lenLabels,
        dated, byDay, bestDay, hardest, hardestSr: hardest ? max(hardest) : 0, longest, fastest, newest, totalSec, avg,
        favs: (typeof getOsuFavorites === 'function' ? getOsuFavorites() : []).length,
        undated: sets.length - dated.length,
    };
}

/* ---------- pieces ---------- */

function sdKpis(d, big) {
    const items = [
        [sdFmt(d.sets.length), t('sd_total'), t('sd_diffs', { n: sdFmt(d.diffs.length) })],
        [`${d.avg.toFixed(2)}★`, t('sd_avg'), t('sd_avg_sub')],
        [`${d.hardestSr.toFixed(2)}★`, t('sd_max'), d.hardest ? d.hardest.title : ''],
        [t('sd_hours', { n: Math.round(d.totalSec / 3600) }), t('sd_playtime'), t('sd_playtime_sub')],
        [sdFmt(d.mappers.length), t('sd_mappers_n'), t('sd_artists_n', { n: sdFmt(d.artists.length) })],
    ];
    return `<div class="sd-kpis ${big ? 'sd-kpis--big' : ''}">${items.map(([v, l, s]) => `
        <div class="sd-kpi"><div class="sd-kpi-v">${sdEsc(v)}</div><div class="sd-kpi-l">${sdEsc(l)}</div><div class="sd-kpi-s" title="${sdEsc(s)}">${sdEsc(s)}</div></div>`).join('')}</div>`;
}

function sdStarChart(d) {
    const top = Math.max(1, ...d.stars);
    return `<div class="sd-cols sd-cols--stars">${d.stars.map((n, i) => {
        const c = starRatingColor(i + 0.5);
        const label = i === 10 ? '10+' : `${i}`;
        return `<div class="sd-col" title="${sdEsc(t('sd_star_tip', { r: i === 10 ? '10+' : `${i}–${i + 1}`, n: sdFmt(n) }))}">
            <span class="sd-col-n">${n ? sdFmt(n) : ''}</span>
            <span class="sd-col-bar" style="height:${Math.max(n ? 3 : 0, n / top * 100)}%;background:${c}"></span>
            <span class="sd-col-x" style="color:${c}">${label}</span></div>`;
    }).join('')}</div>`;
}

function sdModeBar(d) {
    const total = d.modes.reduce((t, [, n]) => t + n, 0) || 1;
    return `<div class="sd-modebar">${d.modes.filter(([, n]) => n).map(([m, n]) => `
        <span style="flex:${n};background:${SD_MODE_COLORS[m]}" title="${SD_MODE_NAMES[m]}：${sdFmt(n)}（${Math.round(n / total * 100)}%）"></span>`).join('')}</div>
        <div class="sd-modelist">${d.modes.map(([m, n]) => `
        <div class="sd-mode"><span class="sd-mode-ic">${modeIconSvg(m, SD_MODE_COLORS[m])}</span>
            <span class="sd-mode-name">${SD_MODE_NAMES[m]}</span>
            <b>${sdFmt(n)}</b><span class="sd-mode-pct">${Math.round(n / total * 100)}%</span></div>`).join('')}</div>`;
}

/* Ranked horizontal bars, one hue; rows = [label html, count, title]. */
function sdRanked(rows, total, limit, hue) {
    const top = Math.max(1, ...rows.map(r => r[1]));
    const shown = rows.slice(0, limit);
    const rest = rows.slice(limit).reduce((t, r) => t + r[1], 0);
    if (rest) shown.push([`<span class="sd-faint">${sdEsc(t('sd_other'))}</span>`, rest, t('sd_other')]);
    return `<div class="sd-ranked">${shown.map(([lab, n, ttl]) => `
        <div class="sd-rrow" title="${sdEsc(ttl)}：${sdFmt(n)}（${Math.round(n / total * 100)}%）">
            <span class="sd-rlab">${lab}</span>
            <span class="sd-rtrack"><span class="sd-rbar" style="width:${n / top * 100}%;${hue ? `background:${hue}` : ''}"></span></span>
            <span class="sd-rn">${sdFmt(n)}</span></div>`).join('')}</div>`;
}

function sdLangRows(d) {
    return d.langs.map(([k, n]) => {
        const e = OSU_LANGUAGES[k];
        const name = k === 'unknown' ? t('lang_unknown') : e ? t(e.key) : String(k);
        return [`${osuLangFlagHtml(k === 'unknown' ? 1 : k, 'sd-flag')}${sdEsc(name)}`, n, name];
    });
}
function sdGenreRows(d) {
    return d.genres.map(([k, n]) => {
        const name = k === 'unknown' ? t('genre_unspecified') : OSU_GENRES[k] ? t(OSU_GENRES[k]) : String(k);
        return [sdEsc(name), n, name];
    });
}

function sdColsSimple(vals, labels, unit) {
    const top = Math.max(1, ...vals);
    return `<div class="sd-cols">${vals.map((n, i) => `
        <div class="sd-col" title="${labels[i]}${unit}：${sdFmt(n)}">
            <span class="sd-col-n">${n ? sdFmt(n) : ''}</span>
            <span class="sd-col-bar sd-col-bar--plain" style="height:${Math.max(n ? 3 : 0, n / top * 100)}%"></span>
            <span class="sd-col-x">${labels[i]}</span></div>`).join('')}</div>`;
}

function sdArtists(d, limit) {
    return `<div class="sd-artists">${d.artists.slice(0, limit).map(([a, n], i) => `
        <div class="sd-artist" title="${sdEsc(a)}：${sdFmt(n)}">
            <img src="${sdCover(d.artistCover.get(a), 'list')}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">
            <span class="sd-artist-rank">${i + 1}</span>
            <span class="sd-artist-name">${sdEsc(a)}</span><span class="sd-artist-n">${sdFmt(n)}</span></div>`).join('')}</div>`;
}

function sdMappers(d, limit) {
    return sdRanked(d.mappers.slice(0, limit).map(([m, n]) => [sdEsc(m), n, m]), d.sets.length, limit, '#9887ef');
}

/* Contribution calendar: last 26 weeks, one pink light -> dark. */
function sdCalendar(d, weeks = 26) {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const start = new Date(today); // the Sunday that starts the first column
    start.setDate(today.getDate() - today.getDay() - (weeks - 1) * 7);
    const cells = [];
    const max = Math.max(1, ...d.byDay.values());
    for (let i = 0; i < weeks * 7; i++) {
        const day = new Date(start); day.setDate(start.getDate() + i);
        if (day > today) { cells.push('<span class="sd-cal-c sd-cal-c--off"></span>'); continue; }
        const key = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
        const n = d.byDay.get(key) || 0;
        const lvl = n === 0 ? 0 : n >= max * 0.6 ? 4 : n >= max * 0.3 ? 3 : n >= max * 0.1 ? 2 : 1;
        cells.push(`<span class="sd-cal-c sd-l${lvl}" title="${key}：${n}"></span>`);
    }
    return `<div class="sd-cal" style="--weeks:${weeks}">${cells.join('')}</div>
        <div class="sd-cal-key"><span>${sdEsc(t('sd_less'))}</span><i class="sd-l0"></i><i class="sd-l1"></i><i class="sd-l2"></i><i class="sd-l3"></i><i class="sd-l4"></i><span>${sdEsc(t('sd_more'))}</span>
        ${d.bestDay ? `<span class="sd-cal-best">${sdEsc(t('sd_best_day', { d: d.bestDay[0], n: d.bestDay[1] }))}</span>` : ''}</div>`;
}

function sdFacts(d) {
    const fact = (label, s, line, extra) => s ? `
        <div class="sd-fact" style="--cv:url('${sdCover(s.beatmapset_id, 'card')}')">
            <div class="sd-fact-l">${label}</div>
            <div class="sd-fact-v">${extra}</div>
            <div class="sd-fact-t" title="${sdEsc(s.artist)} - ${sdEsc(s.title)}">${sdEsc(s.title)}</div>
            <div class="sd-fact-s">${sdEsc(line)}</div></div>` : '';
    return `<div class="sd-facts">
        ${fact(t('sd_hardest'), d.hardest, d.hardest && d.hardest.artist, `${d.hardestSr.toFixed(2)}★`)}
        ${d.longest ? fact(t('sd_longest'), d.longest.set, `[${d.longest.version}]`, sdTime(d.longest.total_length)) : ''}
        ${d.fastest ? fact(t('sd_fastest'), d.fastest.set, `[${d.fastest.version}]`, `${Math.round(d.fastest.bpm)} BPM`) : ''}
        ${fact(t('sd_newest'), d.newest, d.newest && d.newest.addedAt ? d.newest.addedAt.slice(0, 10) : '', '<span class="sd-new">NEW</span>')}
    </div>`;
}

function sdCard(title, body, cls = '', note = '') {
    return `<section class="sd-card ${cls}"><header class="sd-card-h"><h4>${title}</h4>${note ? `<span>${note}</span>` : ''}</header>${body}</section>`;
}

function sdGrowthCanvas() { return '<div class="sd-growth"><canvas id="sd-growth"></canvas></div>'; }

async function sdDrawGrowth(d) {
    const el = document.getElementById('sd-growth');
    if (!el) return;
    if (typeof Chart === 'undefined') { try { await ensureCharts(); } catch { return; } }
    const labels = [], data = [];
    let run = d.undated;
    if (run) { labels.push(t('stats_dashboard_growth_baseline')); data.push(run); }
    [...d.byDay.entries()].sort((a, b) => a[0].localeCompare(b[0])).forEach(([day, n]) => { run += n; labels.push(day); data.push(run); });
    const ctx = el.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 0, el.parentNode.clientHeight || 160);
    grad.addColorStop(0, 'rgba(244,114,182,.35)'); grad.addColorStop(1, 'rgba(244,114,182,0)');
    sdCharts.push(new Chart(el, {
        type: 'line',
        data: { labels, datasets: [{ data, borderColor: '#f472b6', backgroundColor: grad, fill: true, borderWidth: 2, pointRadius: 0, pointHoverRadius: 5, pointHoverBackgroundColor: '#f472b6', pointHoverBorderColor: '#241f23', pointHoverBorderWidth: 2, tension: 0.3 }] },
        options: {
            responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
            plugins: { legend: { display: false }, tooltip: { displayColors: false, callbacks: { label: c => sdFmt(c.parsed.y) } } },
            scales: {
                x: { grid: { display: false }, border: { display: false }, ticks: { color: 'rgba(244,242,247,.45)', font: { size: 10 }, maxRotation: 0, autoSkip: true, maxTicksLimit: 5 } },
                y: { grid: { color: 'rgba(255,255,255,.05)' }, border: { display: false }, ticks: { color: 'rgba(244,242,247,.45)', font: { size: 10 }, precision: 0, maxTicksLimit: 4 } },
            },
        },
    }));
}

/* ---------- layouts ---------- */

function sdLayout(d) {
    return `<div class="sd sd--a">
        ${sdKpis(d)}
        <div class="sd-bento">
            ${sdCard(t('stats_dashboard_stars_title'), sdStarChart(d), 'sd-span-stars', t('sd_star_colors'))}
            ${sdCard(t('stats_dashboard_modes_title'), sdModeBar(d), 'sd-span-modes')}
            ${sdCard(t('sd_top_artists'), sdArtists(d, 6), 'sd-span-artists')}
            ${sdCard(t('stats_dashboard_langs_title'), sdRanked(sdLangRows(d), d.sets.length, 5), 'sd-span-lang')}
            ${sdCard(t('stats_dashboard_genre_title'), sdRanked(sdGenreRows(d), d.sets.length, 5), 'sd-span-genre')}
            ${sdCard(t('sd_top_mappers', { n: 8 }), sdMappers(d, 8), 'sd-span-mappers')}
            ${sdCard(t('sd_weeks', { n: 26 }), sdCalendar(d, 26), 'sd-span-cal')}
            ${sdCard(t('stats_dashboard_growth_title'), sdGrowthCanvas(), 'sd-span-growth', sdFmt(d.sets.length))}
            ${sdCard('BPM', sdColsSimple(d.bpm, d.bpmLabels, ' BPM'), 'sd-span-bpm')}
            ${sdCard(t('stats_dashboard_length_title'), sdColsSimple(d.len, d.lenLabels, ''), 'sd-span-len')}
            ${sdCard(t('sd_records'), sdFacts(d), 'sd-span-facts')}
        </div></div>`;
}

function sdRender() {
    const body = document.getElementById('stats-dashboard-body');
    if (!body) return;
    sdCharts.forEach(c => c.destroy());
    sdCharts = [];
    const d = sdCompute();
    if (!d.sets.length) { body.innerHTML = `<p class="osu-empty">${t('stats_dashboard_empty')}</p>`; return; }
    body.className = 'sd-body';
    body.innerHTML = sdLayout(d);
    requestAnimationFrame(() => sdDrawGrowth(d));
}

window.openStatsDashboardModal = function () {
    document.getElementById('stats-dashboard-modal').style.display = 'flex';
    document.getElementById('stats-dashboard-modal').classList.add('sd-modal');
    sdRender();
};
window.closeStatsDashboardModal = function () {
    document.getElementById('stats-dashboard-modal').style.display = 'none';
    sdCharts.forEach(c => c.destroy());
    sdCharts = [];
};
