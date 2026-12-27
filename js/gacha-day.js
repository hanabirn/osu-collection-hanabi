/* 🎰 每日轉蛋, the light part every page has: opens the machine (js/gacha.js, with three.js) when its page is
   shown, and brings a signed-in visitor their coins on the first visit of a UTC day, wherever on the site. */
const gachaDayKey = () => `${(getLoggedInOsuUser() || {}).id}:${Math.floor(Date.now() / 864e5)}`;
window.gachaDayDone = () => { try { localStorage.setItem('gacha_day', gachaDayKey()); } catch { /* private mode */ } };

function ensureGachaPage() {
    import(new URL('js/gacha.js', document.baseURI).href).then((m) => m.mount())
        .catch((e) => { console.warn('gacha', e); document.getElementById('gacha-root').innerHTML = `<p class="osu-empty">${escHtml(t('gacha_nogl'))}</p>`; });
}

async function gachaDailyCoins() {
    let done = null; try { done = localStorage.getItem('gacha_day'); } catch { return; }
    if (!getOsuAuthToken() || isOsuAuthTokenExpired() || done === gachaDayKey() || document.getElementById('page-gacha').style.display !== 'none') return;
    try {
        const r = await fetch('/.netlify/functions/gacha', { method: 'POST', headers: { Authorization: `Bearer ${getOsuAuthToken()}`, 'Content-Type': 'application/json' }, body: '{"a":"day"}' });
        if (!r.ok) return;
        const d = await r.json(); window.gachaDayDone();
        if (d.gift) showShareToast(`🎰 ${t('nav_gacha')}：＋${d.gift}（${t('gacha_have', { n: d.n })}）`);
    } catch { /* the next visit today tries again */ }
}
window.addEventListener('load', () => setTimeout(gachaDailyCoins, 5000));
document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(gachaDailyCoins, 3000); }); // a tab or the app left open overnight
