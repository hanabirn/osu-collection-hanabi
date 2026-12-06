'use strict';
/* 「osu! 遊戲收藏」in the desktop app (desktop/): the visitor's own collection.db side by side with the site's
   categories, read straight from the osu! folder, so nothing is picked or uploaded.
   Every row has a tick box; the buttons work on the ticked rows only:
   - ← 匯入: ticked osu! collections become / join same-named categories (applyImportedCollections in js/osu.js)
   - 寫進 osu! →: ticked categories (and 最愛) replace the same-named in-game collections; the others are kept
   - 從 osu! 刪除: ticked in-game collections are removed (the maps themselves stay in osu!) The app backs the old file up first and refuses while osu! runs (osu! rewrites
     collection.db when it exits, which would undo the write).
   MD5 <-> set comes from osu!.db (js/local-db-match.js parseOsuDb), so only maps that aren't downloaded need the
   osu! API. In a normal browser this file does nothing: the dialog keeps its upload / download buttons.
   With osu!lazer installed, a switch shows lazer's collections instead (read from a copy of lazer's database):
   those can only be imported here. Writing into lazer's database from outside could break it, so it isn't offered. */
(function () {
    const D = window.osuDesktop;
    if (!D || !D.writeCollection) return;

    let data = null;      // { osu: Map name -> Set<md5>, lazer: Map | null, byMd5, byBeatmap: Map beatmapId -> md5 } | { missing: true }
    let src = 'stable';   // which game's collections the table shows: 'stable' or 'lazer'
    const cols = () => (src === 'lazer' && data.lazer ? data.lazer : data.osu);
    let running = null;   // osu! running?
    let backups = { list: [], lastWrite: 0 };
    let busy = false;
    let poll = null;
    const ticked = new Set(); // row names ticked (osu! collections and / or site categories)
    // md5 -> set id for difficulties that aren't on this computer, as the osu! API answered (kept between visits)
    const KNOWN_KEY = 'dcol_md5_sets_v1';
    const known = new Map((() => { try { return JSON.parse(localStorage.getItem(KNOWN_KEY) || '[]'); } catch { return []; } })());
    const saveKnown = () => { try { localStorage.setItem(KNOWN_KEY, JSON.stringify([...known].slice(-20000))); } catch { /* full: still known this visit */ } };
    let looking = false;

    const esc = (s) => (typeof escHtml === 'function' ? escHtml(String(s)) : String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`));
    const fmtWhen = (ms, sec) => { try { return new Date(ms).toLocaleString(document.documentElement.lang || undefined, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', ...(sec ? { second: '2-digit' } : {}) }); } catch { return new Date(ms).toLocaleString(); } };
    // "collection-20261205-093012.db" -> ms
    const backupWhen = (name) => { const m = /(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)/.exec(name); return m ? Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : 0; };

    async function load() {
        const out = { osu: new Map(), byMd5: new Map(), byBeatmap: new Map() };
        try {
            const db = await window.osuLocalDb();
            out.byMd5 = db.byMd5;
            for (const [md5, e] of db.byMd5) if (e.beatmapId > 0) out.byBeatmap.set(e.beatmapId, md5);
        } catch (err) { console.warn('[desktop-collections] osu!.db', err); }
        const res = await fetch(D.collectionUrl()).catch(() => null);
        if (!res || !res.ok) out.missing = true;
        else out.osu = parseCollectionDb(await res.arrayBuffer());
        out.lazer = null;
        try {
            const lz = typeof window.osuLazer === 'function' ? await window.osuLazer() : null;
            if (lz) out.lazer = new Map(lz.collections.map((c) => [c.name, new Set(c.md5s)]));
        } catch (err) { console.warn('[desktop-collections] lazer', err); }
        if (out.missing && out.lazer) src = 'lazer'; // only lazer on this computer
        data = out;
        try { backups = (await D.backups()) || backups; } catch { /* keep */ }
    }

    // which set an in-game md5 is: the site's own set first (the same .osu file can sit in two sets on disk),
    // then what the API said before, then osu!.db
    function resolver(setById) {
        const siteMd5 = new Map();
        for (const [id, set] of setById) for (const b of set.beatmaps) { const h = data.byBeatmap.get(b.beatmap_id); if (h) siteMd5.set(h, id); }
        return (h) => siteMd5.get(h) || known.get(h) || (data.byMd5.get(h) || {}).setId || 0;
    }

    // ask the osu! API about in-game md5s nobody knows yet (maps not downloaded), a few at a time, then redraw
    async function lookUpUnknown() {
        if (looking || !data) return;
        const { setById } = osuCollectionBuckets();
        const resolve = resolver(setById);
        const todo = [...new Set([...data.osu.values(), ...(data.lazer ? data.lazer.values() : [])].flatMap((h) => [...h]))].filter((h) => !resolve(h) && !known.has(h)).slice(0, 2000);
        if (!todo.length) return;
        looking = true;
        for (let i = 0; i < todo.length; i += 10) {
            const chunk = todo.slice(i, i + 10);
            const res = await Promise.all(chunk.map((h) => osuFetch(`h=${h}`).catch(() => null)));
            // 0 = osu! doesn't know it either (deleted / unsubmitted): don't ask again
            res.forEach((r, k) => { const bm = r && r[0]; known.set(chunk[k], bm && bm.beatmapset_id ? parseInt(bm.beatmapset_id) : 0); });
            if (i % 50 === 0) render();
        }
        saveKnown();
        looking = false;
        render();
    }

    // one row per name: the site's categories first (in their order), then collections only in osu!
    function rows() {
        const { buckets, setById } = osuCollectionBuckets();
        const resolve = resolver(setById);
        const names = [...buckets.keys(), ...[...cols().keys()].filter((n) => !buckets.has(n)).sort((a, b) => a.localeCompare(b))];
        return names.map((name) => {
            const site = buckets.get(name) || null;
            const hashes = cols().get(name) || null;
            let osuSets = null, unknown = 0;
            if (hashes) {
                osuSets = new Set();
                for (const h of hashes) { const id = resolve(h); if (id > 0) osuSets.add(id); else unknown++; }
            }
            let state;
            if (!hashes) state = t('dcol_only_site');
            else if (!site) state = t('dcol_only_osu');
            else {
                const more = [...site].filter((id) => !osuSets.has(id)).length;
                const less = [...osuSets].filter((id) => !site.has(id)).length;
                const parts = [];
                if (more) parts.push(t('dcol_more_site', { n: more }));
                if (less) parts.push(t('dcol_more_osu', { n: less }));
                state = parts.length ? parts.join(' · ') : t('dcol_same');
            }
            return { name, site, osuSets, unknown, state, same: !!(site && hashes && state === t('dcol_same')) };
        });
    }

    function render() {
        const box = document.getElementById('dcol');
        if (!box) return;
        if (!data) { box.innerHTML = `<p class="dcol-msg">${esc(t('dcol_loading'))}</p>`; return; }
        const list = rows();
        const siteN = list.filter((r) => r.site).length;
        const osuN = cols().size;
        const lz = src === 'lazer';
        const allNames = list.map((r) => r.name);
        // what the ticks mean for each button
        const nImport = list.filter((r) => ticked.has(r.name) && r.osuSets).length;
        const nWrite = list.filter((r) => ticked.has(r.name) && r.site).length;
        const canEdit = running === false && !busy;
        const status = lz ? '' : running === null ? '' : running
            ? `<span class="dcol-dot is-run"></span>${esc(t('dcol_running'))}`
            : `<span class="dcol-dot"></span>${esc(t('dcol_closed'))}`;
        box.innerHTML = `
            ${data.lazer ? `<div class="dcol-src" role="tablist">${['stable', 'lazer'].map((v) => `<button type="button" role="tab" data-src="${v}" aria-selected="${src === v}">osu!${v}</button>`).join('')}</div>` : ''}
            <div class="dcol-head">
                <span class="dcol-status">${status}</span>
                <span class="dcol-sub">${esc(t('dcol_summary', { a: osuN, b: siteN }))}${backups.lastWrite && !lz ? ` · ${esc(t('dcol_last', { when: fmtWhen(backups.lastWrite) }))}` : ''}</span>
            </div>
            ${data.missing && !lz ? `<p class="dcol-msg">${esc(t('dcol_none'))}</p>` : ''}
            ${lz ? `<p class="dcol-msg">${esc(t('dcol_lazer_note'))}</p>` : ''}
            <div class="dcol-table" role="table">
                <div class="dcol-row dcol-th" role="row">
                    <span class="dcol-c-tick">${allNames.length ? `<input type="checkbox" data-all="1" ${ticked.size && allNames.every((n) => ticked.has(n)) ? 'checked' : ''} aria-label="${esc(t('dcol_tick_all'))}" title="${esc(t('dcol_tick_all'))}">` : ''}</span><span>${esc(t('dcol_col_name'))}</span><span class="dcol-num">osu!</span><span class="dcol-num">${esc(t('dcol_col_site'))}</span><span>${esc(t('dcol_col_state'))}</span>
                </div>
                ${list.map((r) => `
                <div class="dcol-row${r.same ? ' is-same' : ''}" role="row">
                    <span class="dcol-c-tick"><input type="checkbox" data-n="${esc(r.name)}" ${ticked.has(r.name) ? 'checked' : ''} aria-label="${esc(r.name)}"></span>
                    <span class="dcol-name" title="${esc(r.name)}">${esc(r.name)}</span>
                    <span class="dcol-num">${r.osuSets ? r.osuSets.size : '—'}${r.unknown ? `<small title="${esc(t('dcol_unknown', { n: r.unknown }))}"> +${r.unknown}</small>` : ''}</span>
                    <span class="dcol-num">${r.site ? r.site.size : '—'}</span>
                    <span class="dcol-state">${esc(r.state)}</span>
                </div>`).join('')}
            </div>
            <div class="dcol-actions">
                <button type="button" class="btn" data-a="import" ${nImport && !busy ? '' : 'disabled'}>${esc(t('dcol_import_btn', { n: nImport }))}</button>
                ${lz ? '' : `<button type="button" class="btn btn-primary" data-a="write" ${nWrite && canEdit ? '' : 'disabled'} title="${running ? esc(t('dcol_need_close')) : ''}">${esc(t('dcol_write_btn', { n: nWrite }))}</button>
                <button type="button" class="btn dcol-del" data-a="delete" ${nImport && canEdit ? '' : 'disabled'} title="${running ? esc(t('dcol_need_close')) : ''}">${esc(t('dcol_delete_btn', { n: nImport }))}</button>`}
            </div>
            ${ticked.size || lz ? '' : `<p class="dcol-msg">${esc(t('dcol_tick_hint'))}</p>`}
            <div class="dcol-foot"${lz ? ' hidden' : ''}>
                ${backups.list.length ? `<label>${esc(t('dcol_backups', { n: backups.list.length }))}
                    <select data-a="pick">${backups.list.map((b) => `<option value="${esc(b)}">${esc(fmtWhen(backupWhen(b), true))}</option>`).join('')}</select></label>
                    <button type="button" class="btn btn-ghost" data-a="restore" ${running === false && !busy ? '' : 'disabled'}>${esc(t('dcol_restore'))}</button>` : `<span>${esc(t('dcol_no_backups'))}</span>`}
            </div>`;
    }

    function setStatus(msg, color) {
        const el = document.getElementById('collection-db-status');
        if (el) { el.innerText = msg; el.style.color = color || '#c8a2e0'; }
    }

    async function doImport() {
        const names = [...ticked].filter((n) => cols().has(n));
        if (!names.length || busy) return;
        if (typeof verifyOsuPassword === 'function' && !(await verifyOsuPassword())) return;
        busy = true; render();
        try {
            const named = [];
            const unknownHashes = new Set();
            const resolve = resolver(osuCollectionBuckets().setById);
            for (const name of names) {
                const entries = [];
                const left = new Set();
                for (const h of cols().get(name) || []) { const id = resolve(h); if (id > 0) entries.push({ setId: id }); else { unknownHashes.add(h); left.add(h); } }
                named.push({ name, entries, hashes: left });
            }
            // difficulties not on this computer: ask osu! which set they belong to (as the file upload does)
            const hashToSet = {};
            const list = [...unknownHashes];
            for (let i = 0; i < list.length; i += 10) {
                setStatus(t('collection_db_fetching', { done: i, total: list.length }));
                const chunk = list.slice(i, i + 10);
                const res = await Promise.all(chunk.map((h) => osuFetch(`h=${h}`).catch(() => null)));
                res.forEach((r, k) => { const bm = r && r[0]; if (bm && bm.beatmapset_id) { hashToSet[chunk[k]] = parseInt(bm.beatmapset_id); known.set(chunk[k], hashToSet[chunk[k]]); } });
            }
            saveKnown();
            let missed = 0;
            for (const c of named) {
                for (const h of c.hashes) { if (hashToSet[h]) c.entries.push({ setId: hashToSet[h] }); else missed++; }
                delete c.hashes;
            }
            const report = await applyImportedCollections(named, (m) => setStatus(m));
            report.unresolved += missed;
            const msg = t('collection_io_import_done', { sets: report.addedSets, cats: report.touchedCats, missed: report.unresolved });
            setStatus(msg, '#34d399');
            if (typeof showShareToast === 'function') showShareToast(msg);
            ticked.clear();
        } catch (err) {
            console.error('[desktop-collections] import', err);
            setStatus(t('collection_io_bad_file'), '#ff5252');
        }
        busy = false; render();
    }

    async function doWrite() {
        if (busy || src !== 'stable') return;
        const all = osuCollectionBuckets();
        const setById = all.setById;
        const buckets = new Map([...all.buckets].filter(([n]) => ticked.has(n)));
        if (!buckets.size) return;
        if (!confirm(t('dcol_write_confirm', { n: buckets.size }))) return;
        busy = true; render();
        try {
            // md5 of every difficulty: from osu!.db, or the osu! API for sets that aren't downloaded
            const md5Of = new Map(data.byBeatmap);
            const need = [...new Set([...buckets.values()].flatMap((b) => [...b]))]
                .filter((id) => setById.get(id).beatmaps.some((b) => !md5Of.has(b.beatmap_id)));
            let failed = 0;
            for (let i = 0; i < need.length; i += 6) {
                setStatus(t('collection_db_fetching', { done: i, total: need.length }));
                const chunk = need.slice(i, i + 6);
                const res = await Promise.all(chunk.map((id) => osuFetch(`s=${id}`).catch(() => null)));
                res.forEach((r) => { if (!r) { failed++; return; } r.forEach((bm) => { if (bm.file_md5) { md5Of.set(parseInt(bm.beatmap_id), bm.file_md5); known.set(bm.file_md5, parseInt(bm.beatmapset_id)); } }); });
            }
            saveKnown();
            const out = new Map(data.osu); // keeps every in-game collection, in its order
            for (const [name, setIds] of buckets) {
                const hashes = new Set();
                setIds.forEach((id) => setById.get(id).beatmaps.forEach((b) => { const h = md5Of.get(b.beatmap_id); if (h) hashes.add(h); }));
                out.set(name, hashes);
            }
            // the latest data first: osu! may have changed the file since the dialog opened
            const fresh = await fetch(D.collectionUrl()).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
            if (fresh) { const now = parseCollectionDb(fresh); for (const [n, h] of now) if (!buckets.has(n)) out.set(n, h); }
            const r = await D.writeCollection(buildCollectionDb(out));
            if (!r || !r.ok) throw new Error(r && r.error === 'running' ? t('dcol_need_close') : (r && r.error) || 'write');
            const msg = t('dcol_write_done', { n: buckets.size }) + (failed ? ` ${t('collection_db_done_partial', { n: failed })}` : '');
            setStatus(msg, failed ? '#f59e0b' : '#34d399');
            if (typeof showShareToast === 'function') showShareToast(msg);
            ticked.clear();
            await load();
        } catch (err) {
            console.error('[desktop-collections] write', err);
            setStatus(t('dcol_write_fail', { err: err.message || err }), '#ff5252');
        }
        busy = false; render();
    }

    // take the ticked collections out of osu! (only the lists: the maps stay installed)
    async function doDelete() {
        const names = [...ticked].filter((n) => data.osu.has(n));
        if (busy || !names.length || src !== 'stable') return;
        if (!confirm(t('dcol_delete_confirm', { n: names.length, list: names.slice(0, 8).join('\n') + (names.length > 8 ? '\n…' : '') }))) return;
        busy = true; render();
        try {
            // from the file as it is now: osu! may have changed it since the dialog opened
            const fresh = await fetch(D.collectionUrl()).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
            const out = fresh ? parseCollectionDb(fresh) : new Map(data.osu);
            for (const n of names) out.delete(n);
            const r = await D.writeCollection(buildCollectionDb(out));
            if (!r || !r.ok) throw new Error(r && r.error === 'running' ? t('dcol_need_close') : (r && r.error) || 'write');
            const msg = t('dcol_delete_done', { n: names.length });
            setStatus(msg, '#34d399');
            if (typeof showShareToast === 'function') showShareToast(msg);
            ticked.clear();
            await load();
        } catch (err) {
            console.error('[desktop-collections] delete', err);
            setStatus(t('dcol_write_fail', { err: err.message || err }), '#ff5252');
        }
        busy = false; render();
    }

    async function doRestore(name) {
        if (busy || !name) return;
        if (!confirm(t('dcol_restore_confirm', { when: fmtWhen(backupWhen(name)) }))) return;
        busy = true; render();
        const r = await D.restoreCollection(name).catch((e) => ({ ok: false, error: String(e) }));
        if (r && r.ok) setStatus(t('dcol_restore_done', { when: fmtWhen(backupWhen(name)) }), '#34d399');
        else setStatus(t('dcol_write_fail', { err: r && r.error === 'running' ? t('dcol_need_close') : (r && r.error) || '?' }), '#ff5252');
        await load();
        busy = false; render();
    }

    async function checkRunning() {
        const was = running;
        try { running = !!(await D.running()); } catch { running = null; }
        if (running !== was) render();
    }

    // the dialog: the comparison on top, the file buttons folded away under 手動用檔案
    function setup() {
        const modal = document.querySelector('#collection-db-modal .pp-calc-modal');
        if (!modal || document.getElementById('dcol')) return;
        // easy to find in the app: a labelled button in the collection's 工具 menu, and the icon's tip says what it does now
        const icon = document.querySelector('[onclick="openCollectionDbModal()"]');
        if (icon) { icon.dataset.i18nTitle = 'dcol_btn_title'; icon.setAttribute('aria-label', t('dcol_btn_title')); }
        const batch = document.querySelector('.collection-tools-batch');
        if (batch && !batch.querySelector('.dcol-open')) {
            const open = document.createElement('button');
            open.type = 'button'; open.className = 'btn dcol-open'; open.dataset.i18n = 'dcol_open_btn'; open.textContent = t('dcol_open_btn');
            open.addEventListener('click', () => openCollectionDbModal());
            batch.prepend(open);
            // the browser's "allow this site to download several files" prompt doesn't exist in the app
            batch.querySelector('[data-i18n="batch_dl_hint"]')?.style.setProperty('display', 'none');
        }
        modal.classList.add('dcol-modal');
        const title = modal.querySelector('.pp-calc-title');
        const status = document.getElementById('collection-db-status');
        const manual = document.createElement('details');
        manual.className = 'dcol-manual';
        manual.innerHTML = `<summary data-i18n="dcol_manual">${esc(t('dcol_manual'))}</summary>`;
        for (const el of [...modal.children]) if (el !== title && !el.classList.contains('pp-calc-close') && el !== status) manual.appendChild(el);
        const box = document.createElement('div');
        box.id = 'dcol';
        title.after(box);
        box.after(manual);
        manual.after(status);
        box.addEventListener('change', (e) => {
            const cb = e.target.closest('input[type=checkbox]');
            if (!cb) return;
            if (cb.dataset.all) { ticked.clear(); if (cb.checked) for (const r of rows()) ticked.add(r.name); }
            else if (cb.dataset.n) { if (cb.checked) ticked.add(cb.dataset.n); else ticked.delete(cb.dataset.n); }
            render();
        });
        box.addEventListener('click', (e) => {
            const sb = e.target.closest('button[data-src]');
            if (sb && sb.dataset.src !== src) { src = sb.dataset.src; ticked.clear(); render(); return; }
            const b = e.target.closest('button[data-a]');
            if (!b) return;
            if (b.dataset.a === 'import') doImport();
            else if (b.dataset.a === 'write') doWrite();
            else if (b.dataset.a === 'delete') doDelete();
            else if (b.dataset.a === 'restore') doRestore(box.querySelector('select[data-a=pick]')?.value);
        });
        // opened: read both sides again and watch whether osu! is running
        new MutationObserver(() => {
            const open = document.getElementById('collection-db-modal').style.display !== 'none';
            if (open && !poll) { data = null; render(); load().then(() => { render(); lookUpUnknown(); }); checkRunning(); poll = setInterval(checkRunning, 2000); }
            if (!open && poll) { clearInterval(poll); poll = null; }
        }).observe(document.getElementById('collection-db-modal'), { attributes: true, attributeFilter: ['style'] });
        // the language changed: the labels are drawn here
        new MutationObserver(render).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setup); else setup();

    const css = document.createElement('style');
    css.textContent = `
    .dcol-modal { width: min(760px, calc(100vw - 32px)); max-width: none; }
    #dcol { display: grid; gap: 10px; }
    .dcol-src { display: inline-flex; justify-self: start; padding: 2px; gap: 2px; border-radius: 9px; background: var(--bg-input, rgba(255,255,255,.06)); border: 1px solid var(--border-subtle, rgba(255,255,255,.12)); }
    .dcol-src button { padding: 4px 14px; border: 0; border-radius: 7px; background: none; color: var(--text-muted, rgba(255,255,255,.6)); font: inherit; font-size: var(--fs-13, 13px); font-weight: 700; cursor: pointer; }
    .dcol-src button[aria-selected="true"] { background: rgba(var(--pink-rgb, 244,114,182), .22); color: #fff; }
    .dcol-foot[hidden] { display: none; }
    .dcol-head { display: flex; flex-wrap: wrap; gap: 4px 14px; align-items: baseline; justify-content: space-between; }
    .dcol-status { display: inline-flex; align-items: center; gap: 7px; font-weight: 700; }
    .dcol-dot { width: 9px; height: 9px; border-radius: 50%; background: #34d399; box-shadow: 0 0 8px rgba(52,211,153,.6); }
    .dcol-dot.is-run { background: #f59e0b; box-shadow: 0 0 8px rgba(245,158,11,.6); }
    .dcol-sub, .dcol-foot, .dcol-msg { font-size: var(--fs-13, 13px); color: var(--text-muted, rgba(255,255,255,.6)); }
    .dcol-msg { margin: 0; }
    .dcol-table { max-height: min(46vh, 440px); overflow: auto; border: 1px solid var(--border-subtle, rgba(255,255,255,.1)); border-radius: 10px; }
    .dcol-row { display: grid; grid-template-columns: 28px minmax(0, 1fr) 64px 64px minmax(0, 1.1fr); gap: 8px; align-items: center; padding: 5px 10px; font-size: var(--fs-13, 13px); border-top: 1px solid var(--border-subtle, rgba(255,255,255,.06)); }
    .dcol-row:first-child { border-top: 0; }
    .dcol-th { position: sticky; top: 0; z-index: 1; background: var(--bg-card, #241d22); font-weight: 700; color: var(--text-muted, rgba(255,255,255,.6)); }
    .dcol-row.is-same > span:not(.dcol-c-tick) { opacity: .6; }
    .dcol-name, .dcol-state { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .dcol-state { color: var(--text-muted, rgba(255,255,255,.7)); }
    .dcol-row > span:last-child { padding-left: 10px; }
    .dcol-num { text-align: right; font-variant-numeric: tabular-nums; }
    .dcol-num small { color: var(--text-muted, rgba(255,255,255,.5)); }
    .dcol-c-tick input { width: 16px; height: 16px; accent-color: var(--accent-pink, #f472b6); }
    .dcol-actions { display: flex; flex-wrap: wrap; gap: 8px; justify-content: space-between; }
    .dcol-actions .btn { flex: 1 1 200px; }
    .dcol-actions .dcol-del { background: rgba(255,82,82,.14); border: 1px solid rgba(255,82,82,.55); color: #ffb4b4; }
    .dcol-actions .dcol-del:not(:disabled):hover { background: rgba(255,82,82,.26); }
    #dcol .btn:disabled { opacity: .4; cursor: not-allowed; filter: grayscale(.6); box-shadow: none; transform: none; }
    .dcol-foot { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .dcol-foot select { margin-left: 6px; padding: 5px 8px; border-radius: 8px; background: var(--bg-input, rgba(255,255,255,.06)); color: inherit; border: 1px solid var(--border-subtle, rgba(255,255,255,.15)); }
    .dcol-foot select option { background: #241d22; color: #f4f2f7; }
    .dcol-manual { margin-top: 12px; }
    .dcol-manual > summary { cursor: pointer; font-size: var(--fs-13, 13px); color: var(--text-muted, rgba(255,255,255,.6)); }
    @media (max-width: 560px) { .dcol-row { grid-template-columns: 24px minmax(0, 1fr) 48px 48px; } .dcol-state { grid-column: 2 / -1; } }`;
    document.head.appendChild(css);
})();
