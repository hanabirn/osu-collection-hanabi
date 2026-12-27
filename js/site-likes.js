/* ===== "Like / share this site" — the small row under the header tagline.

   The like count is server-backed (netlify/functions/site-likes.js). A like
   needs osu! sign-in and counts once per osu! account; the server says
   whether this account has liked. Likes from before 2026-12 (per browser)
   stay in the total as its starting count.
   Sharing uses the native Web Share sheet where available (mobile) and
   falls back to copying the URL (desktop).

   Everything degrades quietly: if the function is unreachable — e.g. a plain
   static server with no Netlify backend, or the Blobs env vars aren't set —
   the count just shows "–" and toggling only flips the local button state. */
(function () {
    'use strict';

    var ENDPOINT = '/.netlify/functions/site-likes';
    var countEl, likeBtn;
    var currentCount = null;   // last known server total, or null if unknown
    var liked = false;         // this osu! account's like (from the server)

    // Since 2026-12 a like needs osu! sign-in and counts once per account
    // (netlify/functions/site-likes.js). The old per-browser flag is dropped.
    try { localStorage.removeItem('site_liked_v1'); } catch (e) { /* fine */ }
    function token() { return typeof getOsuAuthToken === 'function' ? getOsuAuthToken() : null; }
    function authHeaders(extra) {
        var h = extra || {};
        var tk = token();
        if (tk) h.Authorization = 'Bearer ' + tk;
        return h;
    }

    function renderCount(n) {
        if (typeof n === 'number' && isFinite(n)) {
            currentCount = Math.max(0, Math.round(n));
            if (countEl) { countEl.textContent = currentCount.toLocaleString(); if (typeof queueFitSiteHeader === 'function') queueFitSiteHeader(); }
        } else if (countEl) {
            countEl.textContent = ''; // unknown: hidden (css :empty) rather than a lone "–"
        }
    }
    // Re-trigger the CSS bump animation on the count.
    function bump() {
        if (!countEl) return;
        countEl.classList.remove('bump');
        void countEl.offsetWidth;
        countEl.classList.add('bump');
    }
    function setLikedState(liked) {
        if (!likeBtn) return;
        likeBtn.classList.toggle('liked', !!liked);
        likeBtn.setAttribute('aria-pressed', liked ? 'true' : 'false');
    }

    function loadCount() {
        fetch(ENDPOINT, { method: 'GET', headers: authHeaders() })
            .then(function (r) { return r.ok ? r.json() : null; })
            .then(function (d) {
                if (!d) return;
                if (typeof d.likes === 'number') renderCount(d.likes);
                liked = d.liked === true;
                setLikedState(liked);
            })
            .catch(function () { /* offline / no backend */ });
    }

    function toggleLike() {
        if (!token()) {
            if (typeof showShareToast === 'function') showShareToast(t('site_like_login_required'));
            return;
        }
        var nextLiked = !liked;
        liked = nextLiked;
        setLikedState(nextLiked);
        if (currentCount != null) renderCount(currentCount + (nextLiked ? 1 : -1));
        bump();
        fetch(ENDPOINT, {
            method: 'POST',
            headers: authHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({ liked: nextLiked })
        })
            .then(function (r) {
                if (r.status === 401 && typeof showShareToast === 'function') showShareToast(t('site_like_login_required'));
                return r.json().catch(function () { return null; });
            })
            .then(function (d) {
                if (!d) return;
                if (typeof d.likes === 'number') renderCount(d.likes);
                if (typeof d.liked === 'boolean') { liked = d.liked; setLikedState(liked); }
                else { liked = false; setLikedState(false); }
            })
            .catch(function () { /* keep the local state */ });
    }

    function shareSite() {
        var url = location.origin + location.pathname;
        var msg = (typeof t === 'function' ? t('site_share_text') : document.title);
        if (navigator.share) {
            navigator.share({ title: document.title, text: msg, url: url }).catch(function () { /* user cancelled */ });
            return;
        }
        var toast = function () {
            if (typeof showShareToast === 'function') {
                showShareToast(typeof t === 'function' ? t('site_share_copied') : 'Link copied');
            }
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(url).then(toast, toast);
        } else {
            toast();
        }
    }

    // Called from the inline onclick= handlers in index.html.
    window.toggleSiteLike = toggleLike;
    window.refreshSiteLike = loadCount;
    window.shareSite = shareSite;

    function init() {
        countEl = document.getElementById('site-like-count');
        likeBtn = document.getElementById('site-like-btn');
        if (!likeBtn) return;
        loadCount();
        // signing in or out changes whose like it is
        window.addEventListener('storage', function (e) { if (e.key && /osu/i.test(e.key)) loadCount(); });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
