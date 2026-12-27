/* Paste into the page (or load it) and run __contrast(): every visible button, tab and chip whose label is under 4.5:1
   (3:1 for large type) on its own fill, and emoji standing on a coloured fill. Gradients count at their worst colour. */
window.__contrast = (root = document.body) => {
    const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); c.canvas.width = c.canvas.height = 1;
    const rgba = (s) => { c.clearRect(0, 0, 1, 1); c.fillStyle = '#000'; c.fillStyle = s; c.fillRect(0, 0, 1, 1); const d = c.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
    const over = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3])).concat(1), lum = (v) => { const [r, g, b] = v.map((x) => (x /= 255) <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
    const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); }, COL = /(?:rgba?|color|oklab|oklch|hsla?|lab)\([^()]*\)|#[0-9a-f]{3,8}/gi;
    const fills = (el) => { const layers = []; for (let e = el; e; e = e.parentElement) { const s = getComputedStyle(e); if (s.backgroundImage.includes('url(')) return null; const g = s.backgroundImage.match(COL); if (g) { layers.push(g.map(rgba)); if (g.every((x) => rgba(x)[3] > .98)) break; } const b = rgba(s.backgroundColor); if (b[3]) layers.push([b]); if (b[3] > .98) break; } let out = [[20, 17, 20, 1]]; for (const l of layers.reverse()) out = l.flatMap((x) => out.map((o) => over(x, o))).slice(0, 12); return out; };
    const bad = [];
    for (const el of root.querySelectorAll('button, a, [role=tab], [role=button], .btn, .osu-tab')) {
        const text = [...el.childNodes].filter((n) => n.nodeType === 3 || (n.nodeType === 1 && /^(SPAN|B|SMALL|EM|I|STRONG)$/.test(n.tagName))).map((n) => n.textContent).join('').trim(), r = el.getBoundingClientRect(), s = getComputedStyle(el);
        if (!text || !r.width || s.visibility === 'hidden' || +s.opacity < .1 || el.disabled || el.closest('[hidden], canvas, .rp-overlay')) continue;
        const f = fills(el); if (!f) continue; const t = rgba(s.color), px = parseFloat(s.fontSize), need = px >= 24 || (px >= 18.6 && +s.fontWeight >= 700) ? 3 : 4.5, w = Math.min(...f.map((b) => ratio(over(t, b), b)));
        const sat = f.some((b) => Math.max(...b.slice(0, 3)) - Math.min(...b.slice(0, 3)) > 90 && lum(b) > .12);
        if (/[\p{L}\p{N}]/u.test(text) && w < need) bad.push(`${w.toFixed(1)} ${el.className || el.tagName} “${text.slice(0, 14)}”`);
        if (sat && /\p{Extended_Pictographic}/u.test(text)) bad.push(`emoji ${el.className || el.tagName} “${text.slice(0, 14)}”`);
    }
    return [...new Set(bad)];
};
