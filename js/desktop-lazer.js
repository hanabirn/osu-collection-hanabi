'use strict';
/* The desktop app with osu!lazer installed: where a beatmap downloaded in the app goes.
   With both osu!stable and lazer on the computer, a small picker next to the batch-download buttons chooses
   stable (Songs), lazer or both (kept by the app, desktop/main.js oszTarget). lazer gets its maps while it is
   running; maps downloaded while it's closed wait in the app and are handed over when lazer is opened.
   window.osuDesktopTarget tells js/osu.js which message to show after a download. In a browser: nothing. */
(function () {
    const D = window.osuDesktop;
    if (!D || !D.lazerInfo) return;
    let info = null;

    function draw() {
        const batch = document.querySelector('.collection-tools-batch');
        if (!batch || !info) return;
        let box = batch.querySelector('.dl-target');
        // only a choice when both are installed (and lazer's program was found, to hand it the files)
        if (!(info.stable && info.found && info.exe)) { box?.remove(); return; }
        if (!box) {
            box = document.createElement('label');
            box.className = 'dl-target';
            batch.querySelector('#osu-batch-dl-btn')?.before(box);
            box.addEventListener('change', async (e) => {
                const v = e.target.value;
                const now = await D.setDownloadTarget(v).catch(() => null);
                if (now) { info.target = now; window.osuDesktopTarget = now; }
            });
        }
        box.innerHTML = `<span>${escHtml(t('dl_target_label'))}</span>
            <select>${[['stable', 'osu!stable'], ['lazer', 'osu!lazer'], ['both', t('dl_target_both')]]
                .map(([v, lab]) => `<option value="${v}" ${info.target === v ? 'selected' : ''}>${escHtml(lab)}</option>`).join('')}</select>`;
    }
    async function refresh() {
        info = await D.lazerInfo().catch(() => null);
        window.osuDesktopTarget = info ? info.target : null;
        draw();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', refresh); else refresh();
    // the labels are drawn here: again after a language change
    new MutationObserver(draw).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });

    const css = document.createElement('style');
    css.textContent = `
    .dl-target { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: var(--fs-13, 13px); font-weight: 700; color: var(--text-dim, rgba(255,255,255,.7)); }
    .dl-target > span { min-width: 0; }
    .dl-target select { flex: 0 0 auto; }
    .dl-target select { padding: 6px 10px; border-radius: 8px; background: var(--bg-input, rgba(255,255,255,.06)); color: inherit; border: 1px solid var(--border-subtle, rgba(255,255,255,.15)); font: inherit; }
    .dl-target select option { background: #241d22; color: #f4f2f7; }`;
    document.head.appendChild(css);
})();
