/* ===== PWA install + service worker registration =====
   The service worker (sw.js) makes the already-localStorage-backed
   collection page (js/osu.js) actually renderable offline by caching the
   app shell + beatmap cover/avatar images — see sw.js for why the osu! API
   itself stays out of that cache. This file just wires that up and exposes
   an "加到主畫面" button using the standard beforeinstallprompt flow. */
let swRegistration = null;
/* The deploy this page's code came from (scripts/build.mjs writes it in; 'page-build-dev' when not built).
   The site's files are fetched network-first, so a page opened after a deploy already runs the new code even
   while the new service worker is still waiting behind the old one. Then there is nothing for the visitor to
   do: the waiting worker is switched on quietly. Only a page that was open through a deploy (older code) gets
   the "update" card, owner 2026-12-13. */
const PAGE_BUILD_ID = 'page-build-dev';
let swUpdateAsked = false; // this tab asked for the switch (update button), so it reloads
let swQuietSwitch = false; // this tab switched quietly: already up to date, no reload

function waitingBuildId(worker) {
    return new Promise((resolve) => {
        const ch = new MessageChannel();
        const timer = setTimeout(() => resolve(null), 3000);
        ch.port1.onmessage = (e) => { clearTimeout(timer); resolve(e.data); };
        try { worker.postMessage({ type: 'BUILD_ID' }, [ch.port2]); } catch { clearTimeout(timer); resolve(null); }
    });
}
async function onWaitingWorker(reg, justInstalled) {
    const worker = reg.waiting;
    if (!worker) return;
    const id = await waitingBuildId(worker);
    if (id && id === PAGE_BUILD_ID) {
        swQuietSwitch = true;
        showSiteUpdateCard(false);
        const btn = document.getElementById('site-update-btn');
        if (btn) btn.style.display = 'none';
        worker.postMessage({ type: 'SKIP_WAITING' });
        return;
    }
    // A worker left waiting from an earlier deploy (two deploys, update never pressed): look for a newer one
    // before asking. If one is installing, its "installed" step calls this again.
    if (!justInstalled) {
        try { await reg.update(); } catch { /* offline */ }
        if (reg.installing) return;
        if (reg.waiting && reg.waiting !== worker) return onWaitingWorker(reg, true);
    }
    notifySiteUpdateAvailable(reg);
}

if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('/sw.js').then(reg => {
            swRegistration = reg;
            // A worker can already be sitting in "waiting" the moment we
            // register — e.g. this tab was open through a previous deploy
            // and just got refreshed — same situation as updatefound below,
            // just discovered a different way.
            if (reg.waiting) onWaitingWorker(reg);

            reg.addEventListener('updatefound', () => {
                const newWorker = reg.installing;
                if (!newWorker) return;
                newWorker.addEventListener('statechange', () => {
                    // "installed" with an existing controller means this is a
                    // genuine update — the very first install has no
                    // controller yet, so it doesn't need the update prompt.
                    if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                        onWaitingWorker(reg, true);
                    }
                });
            });
            if (typeof initPushNotifications === 'function') initPushNotifications();
        }).catch(e => console.error('SW registration failed:', e));

        // Re-check on return to the tab rather than only on page load, since
        // this is a single-page app a visitor may leave open for a long time.
        document.addEventListener('visibilitychange', () => {
            // update() rejects with InvalidStateError while a first install is
            // still in progress; the next visibility change simply retries.
            if (document.visibilityState === 'visible' && swRegistration) swRegistration.update().catch(() => {});
        });

        // A new worker took over. This tab asked for it (update button): reload into the new code. It was
        // switched on quietly because this page is already the newest: nothing to do. Another tab switched
        // it on while this one runs older code: don't reload under the visitor, show the update card.
        let reloadedForUpdate = false;
        navigator.serviceWorker.addEventListener('controllerchange', () => {
            if (reloadedForUpdate) return;
            if (swUpdateAsked) { reloadedForUpdate = true; window.location.reload(); return; }
            if (swQuietSwitch) { swQuietSwitch = false; return; }
            if (swRegistration) notifySiteUpdateAvailable(swRegistration);
        });
    });
}

function notifySiteUpdateAvailable(registration) {
    const btn = document.getElementById('site-update-btn');
    if (btn) btn.style.display = '';
    // #site-update-toast (index.html) is its own element, deliberately not
    // routed through showShareToast()/#share-toast: that one is shared by
    // every "已加入最愛"-style fire-and-forget confirmation across the
    // site and always carries its own auto-hide timer, so reusing it here
    // would let an unrelated toast clobber the update notice, or have it
    // vanish on a timer before the visitor even notices it. This one only
    // goes away when applySiteUpdate() actually runs (see its onclick in
    // index.html) — the visitor decides when, not a timeout.
    // the card: shown once per visit; "later" leaves only the header's ↻
    fillSiteUpdateCard();
    let dismissed = false;
    try { dismissed = sessionStorage.getItem('site_update_later') === '1'; } catch {}
    if (!dismissed) showSiteUpdateCard(true);
}

/* What changed: the newest site entry of the new version's update notes
   (Discord-bot-only entries don't change the site, so they're skipped), up
   to three of its items as one line each — the part before the first
   "：" / ":" / "；", which is how the notes are written — and a link to them all. */
function fillSiteUpdateCard() {
    const card = document.getElementById('site-update-toast');
    if (!card || typeof t !== 'function') return;
    fetch('/changelog.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((list) => {
        const e = (list || []).find((x) => x.kind !== 'bot');
        if (!e || !e.items) return;
        const texts = e.items.map((it) => (typeof it === 'string' ? it : (it[siteLang] || it.en || it.zh))).filter(Boolean);
        const short = (txt) => {
            const head = txt.split(/[：:；;]/)[0].trim();
            const s = head.length >= 4 ? head : txt;
            return s.length > 70 ? `${s.slice(0, 68)}…` : s;
        };
        document.getElementById('suc-what').innerHTML = texts.slice(0, 3).map((x) => `<li>${escHtml(short(x))}</li>`).join('');
        const more = document.getElementById('suc-more');
        if (more) { more.textContent = t('site_update_more', { n: texts.length }); more.hidden = texts.length <= 1; }
        // "2026-12-02" as that day wherever the visitor is (not UTC midnight)
        const ymd = /^(\d{4})-(\d{2})-(\d{2})/.exec(e.date || '');
        const d = ymd && new Date(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3]));
        if (d && !isNaN(d)) document.getElementById('suc-date').textContent = d.toLocaleDateString(siteLang === 'en' ? 'en-GB' : siteLang, { month: 'numeric', day: 'numeric' });
        const btn = document.getElementById('site-update-btn');
        if (btn) btn.title = [t('site_update_btn_title'), ...texts.slice(0, 3).map(short)].join('\n');
    }).catch(() => {});
}
function showSiteUpdateCard(on) {
    const card = document.getElementById('site-update-toast');
    if (!card) return;
    card.hidden = !on;
    card.classList.toggle('show', on);
}
function dismissSiteUpdate() {
    try { sessionStorage.setItem('site_update_later', '1'); } catch {}
    showSiteUpdateCard(false);
}
// the header's ↻: opens the card again (or closes it)
function toggleSiteUpdateCard() {
    const card = document.getElementById('site-update-toast');
    if (card) showSiteUpdateCard(card.hidden);
}

function applySiteUpdate() {
    // the new worker may already be running (another tab switched it on): then a reload is all it takes
    if (!swRegistration || !swRegistration.waiting) { window.location.reload(); return; }
    swUpdateAsked = true;
    const btn = document.getElementById('site-update-btn');
    if (btn) btn.disabled = true;
    const toast = document.getElementById('site-update-toast');
    if (toast) showSiteUpdateCard(false);
    swRegistration.waiting.postMessage({ type: 'SKIP_WAITING' });
    // The switch waits for the old worker's unfinished requests; if it hasn't come in a few seconds, reload anyway:
    // the site's files are fetched network-first, so the reload brings the new code all the same.
    setTimeout(() => window.location.reload(), 4000);
}

let pwaDeferredInstallPrompt = null;

window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    pwaDeferredInstallPrompt = event;
    const btn = document.getElementById('pwa-install-btn');
    if (btn) btn.style.display = '';
});

window.addEventListener('appinstalled', () => {
    pwaDeferredInstallPrompt = null;
    const btn = document.getElementById('pwa-install-btn');
    if (btn) btn.style.display = 'none';
});

async function promptPwaInstall() {
    if (!pwaDeferredInstallPrompt) return;
    const btn = document.getElementById('pwa-install-btn');
    pwaDeferredInstallPrompt.prompt();
    await pwaDeferredInstallPrompt.userChoice;
    // Whatever the user picked, this specific prompt event is spent —
    // Chrome won't refire beforeinstallprompt until the next eligible visit.
    pwaDeferredInstallPrompt = null;
    if (btn) btn.style.display = 'none';
}

/* ===== Web Push (opt-in) =====
   A toggle in the notification dropdown. Server side:
   netlify/functions/push-subscribe.js (store), push-cron.js (30-min check
   of every subscriber's tracked players' PP), _push-store.js, push-config.js
   (serves the VAPID public key from env). Inert until the site owner sets
   VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / VAPID_SUBJECT — push-config then
   returns an empty key and the toggle stays hidden. */
let pushVapidKey = null;

function urlBase64ToUint8Array(base64) {
    const padding = '='.repeat((4 - (base64.length % 4)) % 4);
    const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from([...raw].map(c => c.charCodeAt(0)));
}

function pushSupported() {
    return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

async function initPushNotifications() {
    const row = document.getElementById('notif-push-row');
    if (!row || !pushSupported()) return;
    try {
        const cfg = await fetch('/.netlify/functions/push-config').then(r => r.json());
        pushVapidKey = cfg && cfg.vapidPublicKey;
    } catch { pushVapidKey = null; }
    // Only offer it to logged-in visitors — there's nothing to check pushes
    // against otherwise (tracked players hang off the osu! account).
    const loggedIn = typeof getLoggedInOsuUser === 'function' && getLoggedInOsuUser();
    if (!pushVapidKey || !loggedIn) { row.hidden = true; return; }
    row.hidden = false;
    await refreshPushToggleLabel();
}

async function currentPushSubscription() {
    const reg = await navigator.serviceWorker.ready;
    return reg.pushManager.getSubscription();
}

async function refreshPushToggleLabel() {
    const label = document.getElementById('notif-push-label');
    if (!label) return;
    const sub = await currentPushSubscription().catch(() => null);
    const on = !!sub && Notification.permission === 'granted';
    const key = on ? 'push_disable' : 'push_enable';
    label.setAttribute('data-i18n', key);   // so a later applyLang() keeps it right
    label.textContent = t(key);
    document.getElementById('notif-push-row')?.classList.toggle('on', on);
}

/* The players payload the server checks — kept in sync from here and from
   js/osu.js's track / untrack paths (they call syncPushPlayers). */
function pushPlayersPayload() {
    if (typeof getTrackedPlayers !== 'function') return [];
    return getTrackedPlayers().map(p => ({ id: String(p.id), username: p.username || null }));
}

async function togglePushNotifications() {
    if (!pushVapidKey) return;
    const existing = await currentPushSubscription().catch(() => null);
    if (existing && Notification.permission === 'granted') {
        try {
            await fetch('/.netlify/functions/push-subscribe', {
                method: 'DELETE', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ endpoint: existing.endpoint }),
            });
        } catch { /* server prune will catch it eventually */ }
        try { await existing.unsubscribe(); } catch {}
        if (typeof showShareToast === 'function') showShareToast(t('push_off'));
        await refreshPushToggleLabel();
        return;
    }
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') {
        if (typeof showShareToast === 'function') showShareToast(t('push_blocked'));
        return;
    }
    try {
        const reg = await navigator.serviceWorker.ready;
        const sub = existing || await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(pushVapidKey),
        });
        const user = getLoggedInOsuUser();
        const res = await fetch('/.netlify/functions/push-subscribe', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ subscription: sub, osuUserId: user && user.id, players: pushPlayersPayload() }),
        });
        if (!res.ok) throw new Error('subscribe failed');
        if (typeof showShareToast === 'function') showShareToast(t('push_on'));
    } catch (e) {
        console.error('push subscribe failed:', e);
        if (typeof showShareToast === 'function') showShareToast(t('push_fail'));
    }
    await refreshPushToggleLabel();
}

/* Called from js/osu.js after the tracked-players list changes, so the
   server's copy stays current without the visitor re-toggling. No-op if
   push isn't on. */
async function syncPushPlayers() {
    if (!pushSupported()) return;
    const sub = await currentPushSubscription().catch(() => null);
    if (!sub || Notification.permission !== 'granted') return;
    const user = typeof getLoggedInOsuUser === 'function' && getLoggedInOsuUser();
    if (!user) return;
    try {
        await fetch('/.netlify/functions/push-subscribe', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ subscription: sub, osuUserId: user.id, players: pushPlayersPayload() }),
        });
    } catch { /* next toggle / cron self-heals */ }
}
