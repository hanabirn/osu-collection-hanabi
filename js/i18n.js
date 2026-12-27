/* ===== i18n =====
   Language dictionaries live in js/i18n/<lang>.js (one file per language).
   Each does `I18N.xx = {...}`, so those <script> tags must load AFTER
   this file declares I18N, and BEFORE any code below calls t()/applyLang(). ===== */
const I18N = {};

const SUPPORTED_LANGS = ['zh', 'zh-Hans', 'en', 'ja', 'ko', 'ru', 'fr', 'es', 'de', 'pl'];
/* A newer language falls back to English (not Chinese) for a sentence it lacks: its file starts from
   I18N.en (js/i18n/pl.js), so English is loaded first. Other parts (replay, event, bot) use it too. */
const LANG_FALLBACK = { pl: 'en' };

/* zh-CN / zh-SG / zh-Hans* -> Simplified; every other zh tag
   (zh-TW / zh-HK / zh-Hant / bare zh) -> Traditional (the `zh` file). */
function resolveZh(code) {
    return /^zh-(cn|sg|hans)/.test(code) ? 'zh-Hans' : 'zh';
}

function detectBrowserLang() {
    for (const tag of navigator.languages || [navigator.language]) {
        const code = tag.toLowerCase();
        if (code.startsWith('zh')) return resolveZh(code);
        const short = code.split('-')[0];
        if (SUPPORTED_LANGS.includes(short)) return short;
    }
    return 'zh';
}
/* the first of the browser's languages, other than English, that the site has; '' when none */
detectBrowserLang.known = () => {
    for (const tag of navigator.languages || [navigator.language]) {
        const code = String(tag || '').toLowerCase(), short = code.split('-')[0];
        if (short === 'zh') return resolveZh(code);
        if (short !== 'en' && SUPPORTED_LANGS.includes(short)) return short;
    }
    return '';
};

let siteLang = window.__LANG || localStorage.getItem('site_lang') || detectBrowserLang();

/* Only the active locale ships in the initial HTML (see the bootstrap in
   index.html). Any other language the switcher picks is fetched on demand,
   once, then cached in I18N. */
const _localeLoads = {};
function loadLocale(lang) {
    if (I18N[lang]) return Promise.resolve();
    if (LANG_FALLBACK[lang] && !I18N[LANG_FALLBACK[lang]]) return loadLocale(LANG_FALLBACK[lang]).then(() => loadLocale(lang));
    return _localeLoads[lang] || (_localeLoads[lang] = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = `js/i18n/${lang}.js`;
        s.async = false;
        s.onload = resolve;
        s.onerror = () => { delete _localeLoads[lang]; reject(new Error('locale load failed: ' + lang)); };
        document.head.appendChild(s);
    }));
}

function applyLang(lang) {
    siteLang = lang;
    try {
        localStorage.setItem('site_lang', lang);
        if (lang !== 'en') localStorage.setItem('site_lang_own', lang); // what L goes back to from English
    } catch (e) {}
    if (I18N[lang]) { applyLangDom(lang); return Promise.resolve(); }
    // (a second switch while this one loads wins)
    return loadLocale(lang).then(() => { if (siteLang === lang) applyLangDom(lang); }).catch(() => applyLangDom('zh'));
}

/* ===== Quick switch: the visitor's own language ⇄ English (owner 2026-12-25) =====
   The L key (js/main.js onGlobalShortcutKeydown), the small button by the header's flag, and the first
   row of the language menu. For a visitor who only ever used English there is nothing to go back to:
   the button and the row stay hidden. */
function quickLangTarget() {
    if (siteLang !== 'en') return 'en';
    let own = '';
    try { own = localStorage.getItem('site_lang_own') || ''; } catch (e) {}
    if (!SUPPORTED_LANGS.includes(own)) own = detectBrowserLang.known() || '';
    return own && own !== 'en' ? own : '';
}
const langName = (lang) => (document.querySelector(`.lang-pill[data-lang="${lang}"]`)?.textContent || lang).trim();
function toggleQuickLang() {
    const to = quickLangTarget();
    if (!to) return;
    const own = to === 'en' ? siteLang : to;
    applyLang(to).then(() => {
        if (siteLang !== to || typeof showShareToast !== 'function') return;
        // said in the visitor's own language, both ways
        const d = I18N[own] || {}, s = to === 'en' ? 'lang_quick_to_en' : 'lang_quick_back';
        const text = d[s] || (I18N[LANG_FALLBACK[own]] || {})[s] || (I18N.en || {})[s] || '';
        if (text) showShareToast(text.split('{lang}').join(langName(own)));
    });
}
function refreshQuickLang() {
    const to = quickLangTarget(), btn = document.getElementById('lang-quick-btn'), row = document.getElementById('lang-quick-row');
    if (btn) {
        btn.hidden = !to;
        btn.textContent = { zh: '繁', 'zh-Hans': '简' }[to] || to.toUpperCase();
        btn.title = t('lang_quick_title', { lang: langName(to) });
        btn.setAttribute('aria-label', btn.title);
    }
    if (row) { row.hidden = !to; row.querySelector('span').textContent = langName(to); }
}

/* Applied text pass — split out of applyLang() so the initial pre-paint
   bootstrap and the on-demand language switch share it. */
function applyLangDom(lang) {
    document.documentElement.lang = lang;
    // the manual's HTML is about to be replaced: drop a search in progress
    const howtoSearch = document.getElementById('howto-search');
    if (howtoSearch && howtoSearch.value) { howtoSearch.value = ''; if (typeof filterHowto === 'function') setTimeout(() => filterHowto(''), 0); }
    const t = I18N[lang] || I18N.zh;
    document.querySelectorAll('[data-i18n]').forEach(el => {
        const key = el.getAttribute('data-i18n');
        if (t[key]) el.innerHTML = t[key];
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
        const key = el.getAttribute('data-i18n-placeholder');
        if (t[key]) el.placeholder = t[key];
    });
    document.querySelectorAll('[data-i18n-title]').forEach(el => {
        const key = el.getAttribute('data-i18n-title');
        if (t[key]) {
            el.title = t[key];
            // Keep an accessible name in sync when the element carries one.
            if (el.hasAttribute('aria-label')) el.setAttribute('aria-label', t[key]);
        }
    });
    // An accessible name with no visible text of its own (sliders, icon controls).
    document.querySelectorAll('[data-i18n-aria]').forEach(el => {
        const key = el.getAttribute('data-i18n-aria');
        if (t[key]) el.setAttribute('aria-label', t[key]);
    });
    // A <select> without a <label> is named by its first option ("全部語言",
    // "預設排序"), which says what it controls. Re-run here so the name
    // follows the language; only names this code set itself are replaced.
    const labelSelects = () => document.querySelectorAll('select').forEach(sel => {
        if (sel.labels && sel.labels.length) return;
        if (sel.hasAttribute('aria-label') && !sel.hasAttribute('data-auto-aria')) return;
        const first = sel.options[0];
        if (!first) return;
        sel.setAttribute('aria-label', first.textContent.trim());
        sel.setAttribute('data-auto-aria', '');
    });
    labelSelects();
    // again once the pages have redrawn their own menus in the new language
    // (the collection page's language / genre filters are filled from script)
    setTimeout(labelSelects, 0);
    if (window.gachaWords) window.gachaWords();
    if (typeof refreshSectionBand === 'function') refreshSectionBand();
    if (typeof refreshReplayHub === 'function') refreshReplayHub();
    document.querySelectorAll('.lang-pill').forEach(btn => {
        btn.classList.toggle('active', btn.getAttribute('data-lang') === lang);
    });
    // Header button just shows the active language's flag chip (the full
    // name is too wide there) — mirror the matching pill's data-flag code.
    const currentPill = document.querySelector(`.lang-pill[data-lang="${lang}"]`);
    const currentLabel = document.getElementById('lang-globe-current');
    if (currentPill && currentLabel) {
        const code = currentPill.dataset.flag;
        currentLabel.innerHTML = /^[a-z]{2}$/.test(code || '') ? `<span class="flag flag--${code}"></span>` : (currentPill.textContent || '');
    }
    refreshQuickLang();
    if (t.title) document.title = t.title;
    if (typeof refreshDynamicContent === 'function') refreshDynamicContent();
    // Re-fit the header once the new labels are in (js/main.js).
    if (typeof queueFitSiteHeader === 'function') setTimeout(queueFitSiteHeader, 0);
}

/* ===== i18n helpers for dynamic content =====
   Only the active locale (+ any the switcher lazy-loaded) is in I18N, so
   neither I18N[siteLang] nor I18N.zh is guaranteed present — fall back to
   the raw key rather than throwing. */
function t(key, params) {
    const dict = I18N[siteLang] || I18N.zh || {};
    const str = dict[key] || (I18N[LANG_FALLBACK[siteLang]] || {})[key] || (I18N.zh || {})[key] || key;
    if (!params) return str.includes('|') ? pluralForms(str, {}) : str;
    // split/join rather than replace(): a string pattern only replaces the
    // first match, and a placeholder may appear twice (batch_dl_confirm).
    return Object.entries(params).reduce((s, [k, v]) => s.split(`{${k}}`).join(v), pluralForms(str, params));
}

/* {n|one|few|many}: the word form for the number n (Polish: 1 utwór, 2 utwory, 5 utworów), by
   Intl.PluralRules of the site language; "other" (fractions) takes the last form. */
function pluralForms(str, params) {
    if (!str.includes('|')) return str;
    let rules = null;
    try { rules = new Intl.PluralRules(siteLang); } catch { /* old browser: last form */ }
    return str.replace(/\{(\w+)\|([^}]*)\}/g, (m, k, list) => {
        const forms = list.split('|');
        const n = Number(String(params[k] != null ? params[k] : '').replace(/[^\d.-]/g, ''));
        const cat = rules && Number.isFinite(n) ? rules.select(n) : 'other';
        const i = cat === 'one' ? 0 : cat === 'few' ? 1 : forms.length - 1;
        return forms[Math.min(i, forms.length - 1)];
    });
}
