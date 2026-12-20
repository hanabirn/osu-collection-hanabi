/* ===== The desktop app: osu!'s own local scores (scores.db) =====
   Only in the app (window.osuDesktop.scoresUrl); the website is unchanged.

   scores.db lists every score osu!stable keeps on this computer, per map MD5
   (also unranked / loved maps and scores never submitted). Two uses:
   - 通關進度 (js/clear-progress.js): the sets whose hardest difficulty is in
     osu!.db get their grade from these scores at once, no API scan. A better
     grade found online is kept; sets not downloaded still need the scan.
   - the beatmap window (js/beatmap-drawer.js): a 我的成績 tab next to the
     global leaderboard lists every local score on the set, newest first,
     with ▶ for its replay (Data\r) and a link to the score on osu! when it
     was submitted.
   osu!lazer's scores (the app reads a copy of lazer's database) are added the same way, with lazer's own
   accuracy and grade, and ▶ plays the replay lazer keeps for each score.
   Format: osu! wiki, "Legacy database file structure" (scores.db). */
(function () {
    const D = window.osuDesktop;
    if (!D || !D.scoresUrl) return;

    /* ----- reading scores.db ----- */
    function parseScoresDb(buffer) {
        const buf = new Uint8Array(buffer);
        const view = new DataView(buffer);
        const dec = new TextDecoder();
        let p = 0;
        const byte = () => buf[p++];
        const short = () => { const v = view.getUint16(p, true); p += 2; return v; };
        const int = () => { const v = view.getInt32(p, true); p += 4; return v; };
        const long = () => { const v = view.getBigInt64(p, true); p += 8; return v; };
        const uleb = () => { let n = 0, s = 0, b; do { b = byte(); n += (b & 0x7f) * 2 ** s; s += 7; } while (b & 0x80); return n; };
        const str = () => { const f = byte(); if (f === 0) return ''; if (f !== 0x0b) throw new Error('scores.db: bad string'); const n = uleb(); const v = dec.decode(buf.subarray(p, p + n)); p += n; return v; };
        const version = int();
        if (!(version > 20100000 && version < 21000000)) throw new Error('not a scores.db file');
        const maps = int();
        const byMd5 = new Map();
        let count = 0;
        for (let i = 0; i < maps; i++) {
            const mapMd5 = str();
            const n = int();
            const list = [];
            for (let j = 0; j < n; j++) {
                const mode = byte(); int(); // game version
                const md5 = str(); const player = str(); str(); // replay md5
                const c = [short(), short(), short(), short(), short(), short()]; // 300 100 50 geki katu miss
                const score = int(); const combo = short(); const perfect = byte() === 1; const mods = int() >>> 0;
                str(); // empty
                const ticks = long(); int(); // -1
                const onlineId = long();
                if (mods & (1 << 23)) p += 8; // Target Practice: its accuracy
                list.push({ mode, md5: md5 || mapMd5, player, c, score, combo, perfect, mods, ticks, onlineId: onlineId > 0n ? String(onlineId) : '', ms: Number((ticks - 621355968000000000n) / 10000n) });
                count++;
            }
            if (list.length) byMd5.set(mapMd5, list);
        }
        return { byMd5, count };
    }
    // osu!lazer's scores (the app reads them from a copy of lazer's database) in the same shape, with lazer's
    // own accuracy and grade (s.lazer) and the replay's key
    function lazerScores(lz) {
        const byMd5 = new Map();
        let count = 0;
        for (const r of (lz && lz.scores) || []) {
            const [key, mode, md5, player, a, b, c, g, k, m, score, combo, perfect, mods, ms, x] = r;
            if (!md5) continue;
            const s = { mode, md5, player, c: [a, b, c, g, k, m], score, combo, perfect: !!perfect, mods, ms, onlineId: '', lazer: { ...x, key } };
            if (!byMd5.has(md5)) byMd5.set(md5, []);
            byMd5.get(md5).push(s);
            count++;
        }
        return { byMd5, count };
    }
    let scoresP = null;
    let dirty = true;
    // stable's scores.db and lazer's scores together, per map MD5 (either may be missing)
    function localScores() {
        if (!scoresP || dirty) {
            dirty = false;
            const stable = fetch(D.scoresUrl()).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`scores.db ${r.status}`)))).then(parseScoresDb);
            const lazer = typeof window.osuLazer === 'function' ? window.osuLazer().then(lazerScores) : Promise.resolve(null);
            const p = Promise.all([stable.catch(() => null), lazer.catch(() => null)]).then(([st, lz]) => {
                if (!st && !lz) throw new Error('no scores');
                const out = { byMd5: new Map(), count: 0 };
                for (const part of [st, lz]) {
                    if (!part) continue;
                    out.count += part.count;
                    for (const [md5, list] of part.byMd5) out.byMd5.set(md5, [...(out.byMd5.get(md5) || []), ...list]);
                }
                return out;
            });
            p.catch((err) => { console.warn('[desktop-scores]', err); if (scoresP === p) scoresP = null; });
            scoresP = p;
        }
        return scoresP;
    }
    window.osuLocalScores = localScores;

    /* ----- accuracy and grade, as osu!stable works them out ----- */
    function accOf(s) {
        if (s.lazer && s.lazer.acc >= 0) return s.lazer.acc; // lazer works accuracy out its own way
        const [a, b, c, g, k, m] = s.c;
        if (s.mode === 1) { const t = a + b + m; return t ? (a + b / 2) / t : 1; }
        if (s.mode === 2) { const t = a + b + c + k + m; return t ? (a + b + c) / t : 1; }
        if (s.mode === 3) { const t = a + b + c + g + k + m; return t ? (300 * (a + g) + 200 * k + 100 * b + 50 * c) / (300 * t) : 1; }
        const t = a + b + c + m; return t ? (300 * a + 100 * b + 50 * c) / (300 * t) : 1;
    }
    function gradeOf(s) {
        if (s.lazer && s.lazer.rank) return s.lazer.rank;
        const [a, b, c, , , m] = s.c;
        const acc = accOf(s);
        let g;
        if (s.mode === 2 || s.mode === 3) {
            const lim = s.mode === 2 ? [0.98, 0.94, 0.9, 0.85] : [0.95, 0.9, 0.8, 0.7];
            g = acc >= 1 ? 'X' : acc > lim[0] ? 'S' : acc > lim[1] ? 'A' : acc > lim[2] ? 'B' : acc > lim[3] ? 'C' : 'D';
        } else {
            const t = a + b + c + m || 1, r3 = a / t, r5 = c / t;
            g = acc >= 1 ? 'X' : r3 > 0.9 && r5 < 0.01 && !m ? 'S' : (r3 > 0.8 && !m) || r3 > 0.9 ? 'A' : (r3 > 0.7 && !m) || r3 > 0.8 ? 'B' : r3 > 0.6 ? 'C' : 'D';
        }
        if ((g === 'X' || g === 'S') && (s.mods & (8 | 1024))) g += 'H'; // HD / FL: silver
        return g;
    }
    // Data\r names them by map MD5 and the date as a file time; lazer's by the file's hash
    const replayKey = (s) => (s.lazer ? s.lazer.key : `r/${s.md5}-${s.ticks - 504911232000000000n}.osr`);
    // the score on the osu! website: stable's (and lazer's legacy) by mode, lazer's own without
    const modePath = ['osu', 'taiko', 'fruits', 'mania'];
    const onlineUrl = (s) => {
        if (s.lazer) return s.lazer.online ? `https://osu.ppy.sh/scores/${s.lazer.online}` : s.lazer.legacyOnline ? `https://osu.ppy.sh/scores/${modePath[s.mode]}/${s.lazer.legacyOnline}` : '';
        return s.onlineId ? `https://osu.ppy.sh/scores/${modePath[s.mode]}/${s.onlineId}` : '';
    };

    /* ----- 通關進度 from local scores ----- */
    let localSets = 0; // difficulties of the collection worked out from scores.db
    async function applyLocalClear() {
        if (typeof clearTargets !== 'function' || typeof window.osuLocalDb !== 'function') return 0;
        const [db, sc] = await Promise.all([window.osuLocalDb(), localScores()]);
        if (!db || !sc) return 0;
        const md5ById = new Map();
        for (const e of db.byMd5.values()) if (e.beatmapId > 0) md5ById.set(e.beatmapId, e.md5);
        const order = (r) => CLEAR_RANK_ORDER.indexOf(r);
        const cache = getClearCache();
        let changed = 0, used = 0;
        for (const x of clearTargets()) {
            const md5 = md5ById.get(Number(x.beatmapId));
            if (!md5) continue; // not downloaded: only the online scan can tell
            used++;
            let r = '', fc = false;
            for (const s of sc.byMd5.get(md5) || []) {
                if (s.mode !== x.mode) continue;
                const g = gradeOf(s);
                if (g === 'F') continue; // a failed play (only lazer keeps them) isn't a clear
                if (!r || order(g) > order(r)) r = g;
                if (s.perfect) fc = true;
            }
            const cur = cache[x.beatmapId];
            if (r) {
                const better = !cur || !cur.r || order(r) > order(cur.r);
                if (better || (fc && !cur.fc)) {
                    cache[x.beatmapId] = better ? { r, fc: fc || !!(cur && cur.fc), t: Date.now(), local: 1 } : { ...cur, fc: true, t: Date.now() };
                    changed++;
                }
            } else if (!cur) {
                cache[x.beatmapId] = { r: '', fc: false, t: Date.now(), local: 1 };
                changed++;
            }
        }
        localSets = used;
        if (changed) saveClearCache(cache);
        return changed;
    }
    async function refreshClear() {
        try { await applyLocalClear(); } catch (err) { console.warn('[desktop-scores] clear', err); return; }
        if (typeof applyCachedPlayStatus === 'function') applyCachedPlayStatus();
        const m = document.getElementById('cp-modal');
        if (m && !m.hidden && typeof renderClearProgress === 'function') renderClearProgress();
    }
    if (typeof openClearProgressModal === 'function') {
        const baseOpen = openClearProgressModal;
        window.openClearProgressModal = function (...args) { const r = baseOpen.apply(this, args); refreshClear(); return r; };
    }
    if (typeof renderClearProgress === 'function') {
        const baseRender = renderClearProgress;
        window.renderClearProgress = function (...args) {
            const r = baseRender.apply(this, args);
            const body = document.getElementById('cp-body');
            if (body && localSets && getLoggedInOsuUser()) body.insertAdjacentHTML('beforeend', `<p class="cp-note cp-local">${escHtml(t('cp_local', { n: localSets.toLocaleString() }))}</p>`);
            return r;
        };
    }
    // the cards' grade badges, once the page has settled, and again after each play
    window.addEventListener('load', () => setTimeout(refreshClear, 3000));
    window.addEventListener('focus', () => { dirty = true; });
    if (D.onNewReplay) D.onNewReplay(() => { dirty = true; setTimeout(refreshClear, 3000); });
    if (D.onLazerChange) D.onLazerChange(() => { dirty = true; });

    /* ----- 我的成績 in the beatmap window ----- */
    let mineView = false; // which tab is showing (kept while the app is open)
    let mineRows = [];
    const fmtDate = (ms) => {
        const lang = siteLang === 'zh' ? 'zh-TW' : siteLang === 'zh-Hans' ? 'zh-CN' : (siteLang || undefined);
        const d = new Date(ms);
        // this year: day and time; older: the date only (keeps the column narrow)
        const o = d.getFullYear() === new Date().getFullYear()
            ? { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }
            : { year: 'numeric', month: 'numeric', day: 'numeric' };
        try { return new Intl.DateTimeFormat(lang, o).format(d); } catch { return d.toLocaleString(); }
    };
    function showMineView(on) {
        mineView = on;
        const tabs = document.getElementById('bm-lb-tabs');
        tabs?.querySelectorAll('button').forEach((b) => b.setAttribute('aria-selected', String((b.dataset.v === 'mine') === on)));
        const table = document.querySelector('#beatmap-drawer .bm-lb-table');
        const box = document.getElementById('bm-mine');
        if (table) table.style.display = on ? "none" : ""; // its own CSS display beats [hidden]
        if (box) box.hidden = !on;
        for (const id of ['bm-lb-count', 'bm-lb-sums']) { const el = document.getElementById(id); if (el) el.style.visibility = on ? 'hidden' : ''; }
    }
    window.drawerLocalScores = async function drawerLocalScores(beatmapId) {
        const setId = typeof beatmapDrawerSetId !== 'undefined' ? beatmapDrawerSetId : 0;
        let db, sc;
        try { [db, sc] = await Promise.all([window.osuLocalDb(), localScores()]); } catch { return; }
        const tabs = document.getElementById('bm-lb-tabs');
        const box = document.getElementById('bm-mine');
        if (!tabs || !box || !db || !sc || setId !== beatmapDrawerSetId) return;
        mineRows = [];
        for (const e of db.byMd5.values()) {
            if (e.setId !== setId) continue;
            for (const s of sc.byMd5.get(e.md5) || []) mineRows.push({ s, e });
        }
        mineRows.sort((a, b) => b.s.ms - a.s.ms);
        tabs.hidden = false;
        tabs.innerHTML = `<span class="bm-seg" role="tablist">
            <button type="button" role="tab" data-v="global">${escHtml(t('bm_lb_global'))}</button>
            <button type="button" role="tab" data-v="mine" title="${escHtml(t('bm_mine_title'))}">${escHtml(t('bm_lb_mine'))} <small>${mineRows.length}</small></button>
        </span>`;
        tabs.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => showMineView(b.dataset.v === 'mine')));
        box.innerHTML = mineRows.length ? `
            <div class="bm-mine-head" aria-hidden="true"><span>${escHtml(t('bm_col_date'))}</span><span>${escHtml(t('drawer_pick_diff'))}</span><span>Mods</span><span>${escHtml(t('bm_col_acc'))}</span><span></span><span>Combo</span><span></span></div>
            <ol class="bm-mine-list">${mineRows.map(({ s, e }, i) => {
                const g = gradeOf(s);
                const mods = s.lazer ? s.lazer.mods.filter((m) => m !== 'CL') : typeof decodeOsuMods === 'function' ? decodeOsuMods(s.mods).filter((m) => m !== 'NM') : [];
                const url = onlineUrl(s);
                return `<li class="bm-mine-row${e.beatmapId === beatmapId ? ' is-cur' : ''}">
                    <span class="bm-mine-date">${escHtml(fmtDate(s.ms))}</span>
                    <span class="bm-mine-diff" title="${escHtml(e.version)}">${escHtml(e.version)}<small>${escHtml(s.player || '')}${s.lazer ? `${s.player ? ' · ' : ''}<i class="bm-mine-lz">lazer</i>` : ''}</small></span>
                    <span class="bm-mine-mods">${mods.length ? '+' + escHtml(mods.join('')) : '—'}</span>
                    <span class="bm-mine-acc">${(accOf(s) * 100).toFixed(2)}%</span>
                    <span class="lb-grade grade-${OSU_RANK_CLASS[g] || 'f'}${g === 'XH' || g === 'SH' ? ' silver' : ''}">${escHtml(SC_GRADE_LABEL[g] || g)}</span>
                    <span class="bm-mine-combo">${s.combo.toLocaleString()}x${s.perfect ? ' <b>FC</b>' : ''}</span>
                    <span class="bm-mine-acts">
                        <button type="button" class="bm-mine-play" data-i="${i}" title="${escHtml(t('bm_mine_replay'))}" aria-label="${escHtml(t('bm_mine_replay'))}">▶</button>
                        ${url ? `<a class="bm-mine-link" href="${escHtml(url)}" target="_blank" rel="noopener noreferrer" title="${escHtml(t('bm_mine_online'))}" aria-label="${escHtml(t('bm_mine_online'))}">${icon('externalLink')}</a>` : ''}
                    </span>
                </li>`;
            }).join('')}</ol>` : `<p class="bm-note">${escHtml(t('bm_mine_none'))}</p>`;
        box.querySelectorAll('.bm-mine-play').forEach((b) => b.addEventListener('click', async () => {
            const row = mineRows[Number(b.dataset.i)];
            if (!row) return;
            try {
                const res = await fetch(D.replayUrl(replayKey(row.s)));
                if (!res.ok) throw new Error(String(res.status));
                const file = new File([await res.arrayBuffer()], replayKey(row.s).split('/').pop());
                if (typeof closeBeatmapDrawer === 'function') closeBeatmapDrawer();
                window.loadReplayFile(file);
            } catch { b.disabled = true; b.title = t('bm_mine_no_replay'); }
        }));
        showMineView(mineView);
    };

    const css = document.createElement('style');
    css.textContent = `
    .bm-lb-tabs { margin-left: auto; }
    .bm-seg { display: inline-flex; padding: 2px; gap: 2px; border-radius: 9px; background: var(--bg-input); border: var(--line) solid var(--border); }
    .bm-seg button { padding: 3px 10px; border: 0; border-radius: 7px; background: none; color: var(--text-dim); font: inherit; font-size: var(--fs-12); font-weight: 700; cursor: pointer; white-space: nowrap; }
    .bm-seg button[aria-selected="true"] { background: rgba(var(--pink-rgb), 0.22); color: #fff; }
    .bm-seg button small { padding: 0 6px; border-radius: 999px; background: rgba(255,255,255,.08); font-weight: 700; }
    .bm-mine { flex: 1; min-height: 0; display: flex; flex-direction: column; border: var(--line) solid var(--border); border-radius: var(--r-card); overflow: hidden; }
    .bm-mine[hidden] { display: none; }
    .bm-mine > .bm-note { padding: 12px; }
    .bm-mine-head, .bm-mine-row { display: grid; grid-template-columns: 108px minmax(0, 1fr) 76px 66px 34px 92px 62px; align-items: center; gap: 8px; padding: 0 12px; }
    .bm-mine-head { flex: none; height: 32px; font-size: var(--fs-12); font-weight: 700; color: var(--text-dim); background: var(--bg-input); }
    .bm-mine-list { flex: 1; min-height: 0; overflow-y: auto; margin: 0; padding: 0; list-style: none; }
    .bm-mine-row { min-height: 40px; font-size: var(--fs-13); border-top: var(--line) solid var(--border); }
    .bm-mine-row.is-cur { background: rgba(var(--pink-rgb), 0.08); }
    .bm-mine-date { color: var(--text-dim); font-variant-numeric: tabular-nums; white-space: nowrap; }
    .bm-mine-diff { min-width: 0; display: flex; flex-direction: column; font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .bm-mine-diff small { font-weight: 500; color: var(--text-dim); font-size: var(--fs-11); overflow: hidden; text-overflow: ellipsis; }
    .bm-mine-mods { color: var(--text-dim); font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .bm-mine-acc { font-weight: 700; text-align: right; font-variant-numeric: tabular-nums; }
    .bm-mine-combo { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .bm-mine-combo b { color: #7ee08a; font-size: var(--fs-11); }
    .bm-mine-lz { font-style: normal; font-weight: 700; color: #f9a8d4; }
    .bm-mine-acts { display: flex; justify-content: flex-end; align-items: center; gap: 4px; }
    .bm-mine-play { width: 28px; height: 28px; border: 0; border-radius: 50%; background: var(--pink); color: #fff; font-size: 12px; cursor: pointer; padding-left: 2px; }
    .bm-mine-play:disabled { opacity: .35; cursor: default; }
    .bm-mine-link { display: inline-grid; place-items: center; width: 26px; height: 26px; border-radius: 7px; color: var(--text-dim); }
    .bm-mine-link:hover { background: rgba(255,255,255,.08); color: #fff; }
    .bm-mine-link svg { width: 14px; height: 14px; }
    @container (max-width: 560px) {
        .bm-mine-head, .bm-mine-row { grid-template-columns: minmax(0, 1fr) 62px 30px 62px; }
        .bm-mine-head span:nth-child(1), .bm-mine-date, .bm-mine-head span:nth-child(3), .bm-mine-mods, .bm-mine-head span:nth-child(6), .bm-mine-combo { display: none; }
    }`;
    document.head.appendChild(css);
})();
