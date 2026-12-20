'use strict';
/* Icon dropdowns (2026-12): a native <select> can't show images in its list,
   so the 探索 > 找圖 mode / status / language filters get a button + list
   drawn here, with a mode icon, the ranked / loved mark or a flag on each row.

   The native <select> stays in the page (hidden) and stays the source of
   truth: picking a row sets select.value and fires 'change', so the
   existing onchange handlers and every bit of code that rebuilds the
   options or sets .value keep working. Option text is mirrored on every
   change of the options (MutationObserver) and of .value (wrapped setter). */

const ISEL_ICONS = {
    mode: v => (v ? modeIconSvg(v) : ''),
    status: v => (v === 'ranked' ? `<span class="isel-st is-ranked">${icon('chevronsUp')}</span>`
        : v === 'loved' ? `<span class="isel-st is-loved">${icon('heart', { filled: true })}</span>` : ''),
    lang: v => (v === 'all' || v === '' ? '' : osuLangFlagHtml(v === 'unknown' ? 1 : v, 'isel-flag')),
    dl: v => (v === 'have' ? `<span class="isel-st is-have">${icon('check')}</span>`
        : v === 'missing' ? `<span class="isel-st is-missing">${icon('download')}</span>` : ''),
};
function iselIcon(kind, v) { const f = ISEL_ICONS[kind]; return f ? f(v) : ''; }

// option text without a leading emoji flag (older option builders add one)
function iselText(opt) {
    return (opt ? opt.textContent : '').replace(/^[\p{Extended_Pictographic}\p{Regional_Indicator}️‍\s]+/u, '').trim();
}

function iconSelect(sel, kind) {
    if (!sel || sel.dataset.isel) return;
    sel.dataset.isel = kind;
    const iconFor = ISEL_ICONS[kind] || (() => '');
    const wrap = document.createElement('div');
    wrap.className = 'isel';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'isel-btn';
    btn.setAttribute('aria-haspopup', 'listbox');
    btn.setAttribute('aria-expanded', 'false');
    const list = document.createElement('div');
    list.className = 'isel-list';
    list.setAttribute('role', 'listbox');
    list.hidden = true;
    sel.parentNode.insertBefore(wrap, sel);
    wrap.append(sel, btn, list);
    sel.classList.add('isel-native');
    sel.tabIndex = -1;
    sel.setAttribute('aria-hidden', 'true');

    let active = -1;
    const opts = () => [...sel.options];
    const row = (o, i) => `<button type="button" role="option" class="isel-opt${o.selected ? ' on' : ''}" data-i="${i}" aria-selected="${o.selected}">
        <span class="isel-ic">${iconFor(o.value)}</span><span class="isel-tx">${escHtml(iselText(o))}</span></button>`;
    function sync() {
        // code that hides the <select> (style.display) hides the whole dropdown
        wrap.style.display = sel.style.display === 'none' ? 'none' : '';
        const o = sel.options[sel.selectedIndex];
        btn.innerHTML = `<span class="isel-ic">${o ? iconFor(o.value) : ''}</span><span class="isel-tx">${escHtml(iselText(o))}</span><span class="isel-caret" aria-hidden="true"></span>`;
        btn.classList.toggle('isel-set', !!o && sel.selectedIndex > 0);
        if (!list.hidden) list.innerHTML = opts().map(row).join('');
    }
    function close(focusBtn) {
        if (list.hidden) return;
        list.hidden = true;
        btn.setAttribute('aria-expanded', 'false');
        wrap.classList.remove('open');
        document.removeEventListener('pointerdown', outside, true);
        if (focusBtn) btn.focus();
    }
    function outside(e) { if (!wrap.contains(e.target)) close(false); }
    function open() {
        list.innerHTML = opts().map(row).join('');
        list.hidden = false;
        wrap.classList.add('open');
        btn.setAttribute('aria-expanded', 'true');
        active = sel.selectedIndex;
        mark();
        const on = list.querySelector('.on');
        if (on) on.scrollIntoView({ block: 'nearest' });
        document.addEventListener('pointerdown', outside, true);
    }
    function mark() {
        list.querySelectorAll('.isel-opt').forEach((b, i) => b.classList.toggle('act', i === active));
        const a = list.querySelector('.act');
        if (a) a.scrollIntoView({ block: 'nearest' });
    }
    function pick(i) {
        close(true);
        if (i < 0 || i === sel.selectedIndex) return;
        sel.selectedIndex = i;
        sel.dispatchEvent(new Event('change', { bubbles: true }));
        sync();
    }
    btn.addEventListener('click', () => (list.hidden ? open() : close(false)));
    list.addEventListener('click', e => { const b = e.target.closest('.isel-opt'); if (b) pick(+b.dataset.i); });
    wrap.addEventListener('keydown', e => {
        const n = sel.options.length;
        if (list.hidden) {
            if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key) && e.target === btn) { e.preventDefault(); open(); }
            return;
        }
        if (e.key === 'Escape') { e.preventDefault(); close(true); }
        else if (e.key === 'ArrowDown') { e.preventDefault(); active = Math.min(n - 1, active + 1); mark(); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); active = Math.max(0, active - 1); mark(); }
        else if (e.key === 'Home') { e.preventDefault(); active = 0; mark(); }
        else if (e.key === 'End') { e.preventDefault(); active = n - 1; mark(); }
        else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(active); }
        else if (e.key === 'Tab') close(false);
    });

    // options rebuilt / retranslated, or .value / .selectedIndex set by code
    new MutationObserver(sync).observe(sel, { childList: true, subtree: true, characterData: true, attributes: true });
    for (const prop of ['value', 'selectedIndex']) {
        const d = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, prop);
        Object.defineProperty(sel, prop, { configurable: true, get() { return d.get.call(this); }, set(v) { d.set.call(this, v); sync(); } });
    }
    sel.addEventListener('change', sync);
    sync();
}

document.addEventListener('DOMContentLoaded', () => {
    iconSelect(document.getElementById('catalog-mode-select'), 'mode');
    iconSelect(document.getElementById('catalog-status-filter'), 'status');
    iconSelect(document.getElementById('catalog-lang-filter'), 'lang');
    // 收藏 > 篩選
    iconSelect(document.getElementById('osu-mode-filter'), 'mode');
    iconSelect(document.getElementById('osu-lang-filter'), 'lang');
    iconSelect(document.getElementById('osu-dl-filter'), 'dl');
});
