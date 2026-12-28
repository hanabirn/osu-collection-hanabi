/* The visitor's own font (🎨 menu). Runs in <head>, before the styles.
   The files are in assets/fonts/ui/v1/ (scripts/site-fonts.py): one small stylesheet per style and script, whose
   fonts are cut into slices, so the browser fetches only the slices with characters on the page. The default font
   fetches nothing. css/base.css (html[data-font]) puts them in order for each language.
   _headers lets browsers keep these files for a year: changed files need a new folder (v2). */
(function () {
    'use strict';
    var KEY = 'site_font', STYLES = ['sans', 'osu', 'round', 'serif', 'hand', 'pixel'], DIR = 'assets/fonts/ui/v1/';
    var LEAD = { zh: 't', 'zh-Hans': 's', ja: 'j', ko: 'k' };
    // pixel: each file has every script; rounded and handwritten have one Chinese font for 繁 and 简
    var root = document.documentElement;
    function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
    function saved() { var f = get(KEY); return STYLES.indexOf(f) < 0 ? '' : f; }
    function add(style, part) {
        if ((style === 'round' || style === 'hand') && part === 's') part = 't';
        var id = 'sf-' + style + '-' + part;
        if (document.getElementById(id)) return;
        var l = document.createElement('link');
        l.id = id; l.rel = 'stylesheet'; l.className = 'site-font-css'; l.href = DIR + (style === 'osu' && part !== 'l' ? 'sans' : style) + '-' + part + '.css'; // osu: only its Latin is its own (scripts/site-font-osu.py)
        document.head.appendChild(l);
    }
    function lang() { return root.dataset.fontLang || get('site_lang') || 'zh'; }
    function load(style, all) {
        if (!style) return;
        var lead = LEAD[lang()];
        if (style === 'pixel') { add(style, lead || 'l'); return; }
        add(style, 'l');
        if (lead) add(style, lead);
        if (all) ['j', 't', 's', 'k'].forEach(function (p) { add(style, p); }); // song titles in other scripts
    }
    function mark() {
        var f = saved();
        document.querySelectorAll('[data-font-pick]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.fontPick === f)); });
    }
    function wear(all) {
        var f = saved();
        document.querySelectorAll('.site-font-css').forEach(function (l) { if (l.id.indexOf('sf-' + f + '-') !== 0) l.remove(); });
        if (f) root.dataset.font = f; else delete root.dataset.font;
        load(f, all);
    }
    window.setSiteFont = function (f) {
        try { if (f) localStorage.setItem(KEY, f); else localStorage.removeItem(KEY); } catch (e) { /* storage off: nothing to keep */ }
        wear(true); mark();
    };
    wear(false);
    document.addEventListener('DOMContentLoaded', mark);
    window.addEventListener('load', function () {
        root.dataset.fontLang = root.lang; load(saved(), true);
        new MutationObserver(function () { root.dataset.fontLang = root.lang; load(saved(), true); }).observe(root, { attributes: true, attributeFilter: ['lang'] });
    });
    window.addEventListener('storage', function (e) { if (e.key === KEY) { wear(true); mark(); } }); // another tab
})();
