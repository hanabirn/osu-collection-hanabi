/* ===== Seasonal decoration (owner 2026-12-27) =====
   On the dates below the opening animation (js/site-intro.js reads window.siteSeason) and the site wear a season: a
   garland under the header, a small thing on the logo, something drifting down behind the page. Plain script, before
   site-intro.js. All shapes are drawn here (SVG / canvas), no pictures. Off: 節日裝飾 in the 🎨 menu (localStorage
   site_season_off). Reduced motion: garland and logo only, nothing moves. Not in a recording (/?rec=, /?render=).
   The first row whose dates hold wins; festivals before the season they fall in. Preview: /?season=<id>. */
(function () {
    // the traditional calendar's month and day (春節, 中秋), from the browser
    const lunar = (d) => { try { const p = Object.fromEntries(new Intl.DateTimeFormat('en-u-ca-chinese', { month: 'numeric', day: 'numeric' }).formatToParts(d).map((x) => [x.type, x.value])); return /^\d+$/.test(p.month) ? [Number(p.month), Number(p.day)] : [0, 0]; } catch { return [0, 0]; } };
    const md = (d) => (d.getMonth() + 1) * 100 + d.getDate();
    const between = (a, b) => (d) => (a <= b ? md(d) >= a && md(d) <= b : md(d) >= a || md(d) <= b);
    const T = (zh, zhs, en, ja, ko, de, es, fr, ru, pl) => ({ zh, 'zh-Hans': zhs, en, ja, ko, de, es, fr, ru, pl });
    // id, when, item on the garland, item colours, what drifts, its colours, the logo's thing, the intro's background, greeting ({y} = the new year)
    const SEASONS = [
        { id: 'newyear', when: between(1231, 103), item: 'flag', c: ['#fcd34d', '#f472b6', '#38bdf8', '#a78bfa'], drift: 'firework', dc: ['#fcd34d', '#f472b6', '#67e8f9', '#c4b5fd', '#fdba74'], hat: 'burst', bg: ['#1d2466', '#080a1c'],
            hi: T('新年快樂 {y}', '新年快乐 {y}', 'Happy New Year {y}', 'あけましておめでとう {y}', '새해 복 많이 받으세요 {y}', 'Frohes neues Jahr {y}', 'Feliz Año Nuevo {y}', 'Bonne année {y}', 'С Новым годом {y}', 'Szczęśliwego Nowego Roku {y}') },
        { id: 'lunar', when: (d) => { const [m, x] = lunar(d), t = lunar(new Date(d.getTime() + 2 * 864e5)); return (m === 1 && x <= 6) || (t[0] === 1 && t[1] <= 2); }, item: 'lantern', c: ['#ef4444', '#ef4444', '#f59e0b'], drift: 'petal', dc: ['#fda4af', '#fb7185', '#fcd34d'], hat: 'knot', bg: ['#4a1220', '#1f0a10'],
            hi: T('春節快樂', '春节快乐', 'Happy Lunar New Year', '旧正月おめでとう', '설날 복 많이 받으세요', 'Frohes Mondneujahr', 'Feliz Año Nuevo Lunar', 'Bonne année lunaire', 'С Лунным Новым годом', 'Szczęśliwego Księżycowego Nowego Roku') },
        { id: 'valentine', when: between(213, 214), item: 'heart', c: ['#fb7185', '#f9a8d4', '#fecdd3'], drift: 'heart', dc: ['#fb7185', '#f9a8d4'], hat: 'heart', bg: ['#43172c', '#1d0c15'],
            hi: T('情人節快樂', '情人节快乐', "Happy Valentine's Day", 'ハッピーバレンタイン', '해피 밸런타인데이', 'Schönen Valentinstag', 'Feliz San Valentín', 'Joyeuse Saint-Valentin', 'С Днём святого Валентина', 'Szczęśliwych Walentynek') },
        { id: 'halloween', when: between(1024, 1031), item: 'pumpkin', c: ['#fb923c', '#a78bfa', '#fb923c'], drift: 'bat', dc: ['#a78bfa', '#6d5a8c'], hat: 'witch', bg: ['#33204a', '#150d1e'],
            hi: T('萬聖節快樂', '万圣节快乐', 'Happy Halloween', 'ハッピーハロウィン', '해피 핼러윈', 'Happy Halloween', 'Feliz Halloween', 'Joyeux Halloween', 'С Хэллоуином', 'Wesołego Halloween') },
        { id: 'xmas', when: between(1218, 1226), item: 'bulb', c: ['#ef4444', '#facc15', '#22c55e', '#60a5fa'], drift: 'snow', dc: ['#ffffff', '#dbeafe'], hat: 'santa', bg: ['#163a35', '#0d1c1c'],
            hi: T('聖誕快樂', '圣诞快乐', 'Merry Christmas', 'メリークリスマス', '메리 크리스마스', 'Frohe Weihnachten', 'Feliz Navidad', 'Joyeux Noël', 'С Рождеством', 'Wesołych Świąt') },
        { id: 'midautumn', when: (d) => { const [m, x] = lunar(d); return m === 8 && x >= 13 && x <= 16; }, item: 'lantern', c: ['#fbbf24', '#fb923c', '#fde68a'], drift: 'spark', dc: ['#fde68a', '#fcd34d'], hat: 'moon', bg: ['#1e2a4d', '#0d1226'],
            hi: T('中秋節快樂', '中秋节快乐', 'Happy Mid-Autumn Festival', '中秋の名月', '즐거운 추석 보내세요', 'Schönes Mondfest', 'Feliz Festival del Medio Otoño', 'Joyeuse fête de la mi-automne', 'С праздником середины осени', 'Radosnego Święta Środka Jesieni') },
        { id: 'sakura', when: between(320, 415), item: 'flower', c: ['#fbcfe8', '#f9a8d4', '#fce7f3'], drift: 'petal', dc: ['#fbcfe8', '#f9a8d4', '#fce7f3'], hat: 'flower', bg: ['#43263a', '#1d1219'] },
        { id: 'summer', when: between(715, 831), item: 'lantern', c: ['#f87171', '#fef3c7', '#38bdf8'], drift: 'spark', dc: ['#fef08a', '#bef264'], hat: 'fan', bg: ['#14304f', '#0b1626'] },
        { id: 'autumn', when: between(1010, 1130), item: 'leaf', c: ['#f97316', '#eab308', '#dc2626'], drift: 'leaf', dc: ['#f97316', '#eab308', '#dc2626'], hat: 'leaf', bg: ['#40240f', '#1c110a'] },
        { id: 'winter', when: between(1201, 210), item: 'flake', c: ['#e0f2fe', '#bae6fd', '#ffffff'], drift: 'snow', dc: ['#ffffff', '#dbeafe'], hat: 'scarf', bg: ['#1c3350', '#0e1826'] },
    ];
    const q = new URLSearchParams(location.search), ask = q.get('season');
    const off = () => { try { return localStorage.getItem('site_season_off') === '1'; } catch { return false; } };
    const now = new Date();
    const S = ask ? SEASONS.find((x) => x.id === ask) : SEASONS.find((x) => x.when(now));
    window.siteSeasons = SEASONS; // tests
    if (!S || q.has('rec') || q.has('render')) return;
    const still = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

    // ---------- shapes: in a box of 20 × 20, hanging from the top middle ----------
    const petal5 = (c, r = 4.4) => [0, 72, 144, 216, 288].map((a) => `<ellipse cx="10" cy="${11 - r}" rx="${r * 0.62}" ry="${r}" fill="${c}" transform="rotate(${a} 10 11)"/>`).join('');
    const LEAF = 'M10 2 C15 5 17 10 10 18 C3 10 5 5 10 2Z';
    const HEART = 'M10 17 C2 11 2 5 6 4.5 C8.5 4.2 10 6.5 10 7.5 C10 6.5 11.5 4.2 14 4.5 C18 5 18 11 10 17Z';
    const ITEM = {
        bulb: (c) => `<rect x="8" y="1" width="4" height="3.6" rx="1" fill="#5b6472"/><path d="M10 4.4 C14.6 7 14.6 13 10 17 C5.4 13 5.4 7 10 4.4Z" fill="${c}"/><ellipse cx="8.4" cy="9" rx="1" ry="2.2" fill="#fff" opacity=".55"/>`,
        lantern: (c) => `<rect x="7.4" y="1.6" width="5.2" height="1.8" rx=".6" fill="#3f3027"/><ellipse cx="10" cy="8.6" rx="6.2" ry="5.4" fill="${c}"/><path d="M10 3.4 V13.8 M6.4 4.4 Q4.8 8.6 6.4 12.8 M13.6 4.4 Q15.2 8.6 13.6 12.8" stroke="rgba(0,0,0,.22)" stroke-width=".7" fill="none"/><rect x="7.6" y="13.6" width="4.8" height="1.5" rx=".6" fill="#3f3027"/><path d="M10 15 V19" stroke="${c}" stroke-width="1.1"/>`,
        pumpkin: (c) => (c === '#a78bfa' ? `<path d="M10 3 L4 8 L6 8 L4.5 12 L8 10.6 L10 14 L12 10.6 L15.5 12 L14 8 L16 8Z" fill="${c}"/>` : `<path d="M10 2.6 V5" stroke="#4d7c0f" stroke-width="1.8"/><ellipse cx="6.8" cy="10.4" rx="4" ry="5.2" fill="${c}"/><ellipse cx="13.2" cy="10.4" rx="4" ry="5.2" fill="${c}"/><ellipse cx="10" cy="10.4" rx="3.6" ry="5.6" fill="#fdba74"/><path d="M6 9.6 L7.4 7.4 L8.8 9.6Z M11.2 9.6 L12.6 7.4 L14 9.6Z M5.8 11.4 Q10 15.4 14.2 11.4 Q10 13 5.8 11.4Z" fill="#3b1d08"/>`),
        heart: (c) => `<path d="${HEART}" fill="${c}"/>`, leaf: (c) => `<path d="${LEAF}" fill="${c}"/><path d="M10 3 V18" stroke="rgba(0,0,0,.25)" stroke-width=".8"/>`,
        flower: (c) => `${petal5(c)}<circle cx="10" cy="11" r="1.6" fill="#fde68a"/>`,
        flake: (c) => `<g stroke="${c}" stroke-width="1.3" stroke-linecap="round">${[0, 60, 120].map((a) => `<path d="M10 4 V16 M8 5.6 L10 7.4 L12 5.6 M8 14.4 L10 12.6 L12 14.4" fill="none" transform="rotate(${a} 10 10)"/>`).join('')}</g>`,
        flag: (c) => `<path d="M1.5 0 H18.5 L10 16Z" fill="${c}"/><path d="M10 0 H18.5 L10 16Z" fill="rgba(0,0,0,.14)"/>`,
        spark: (c) => `<path d="M10 2.5 L11.4 8.6 L17.5 10 L11.4 11.4 L10 17.5 L8.6 11.4 L2.5 10 L8.6 8.6Z" fill="${c}"/>`,
    };
    // on the logo's ring (a 100 × 100 drawing, the ring's radius 41); it may stick out of the box
    const HAT = {
        santa: '<g transform="translate(66 6) rotate(28)"><path d="M-24 10 Q-14 -26 20 -20 Q34 -16 32 0 Q24 -12 16 -8 Q22 0 24 10Z" fill="#dc2626"/><rect x="-28" y="6" width="56" height="12" rx="6" fill="#fff"/><circle cx="32" cy="3" r="7" fill="#fff"/></g>',
        witch: '<g transform="translate(64 8) rotate(24)"><path d="M-16 8 Q-8 -14 4 -34 Q12 -28 10 -20 Q14 -6 18 8Z" fill="#4c1d95"/><ellipse cx="1" cy="10" rx="33" ry="7" fill="#5b21b6"/><path d="M-15 2 L16.500 2 L18 8 L-16 8Z" fill="#fb923c"/></g>',
        burst: `<g transform="translate(82 16)" stroke-width="4" stroke-linecap="round">${Array.from({ length: 12 }, (_, i) => `<path d="M0 ${i % 2 ? -9 : -8} V${i % 2 ? -16 : -23}" stroke="${['#fcd34d', '#f472b6', '#67e8f9'][i % 3]}" transform="rotate(${i * 30})"/>`).join('')}<circle r="3.500" fill="#fff"/></g>`,
        knot: '<g transform="translate(84 74)"><path d="M0 -22 L18 -4 L0 14 L-18 -4Z" fill="#dc2626"/><path d="M0 -13 L9 -4 L0 5 L-9 -4Z" fill="none" stroke="#fcd34d" stroke-width="3"/><path d="M-4 14 V32 M4 14 V32" stroke="#dc2626" stroke-width="4"/></g>',
        heart: '<g transform="translate(66 -8) scale(2) rotate(18 10 10)"><path d="' + HEART + '" fill="#fb7185"/></g>',
        flower: '<g transform="translate(62 -8) scale(1.900)">' + petal5('#f9a8d4', 4.8) + '<circle cx="10" cy="11" r="1.900" fill="#fde68a"/></g>',
        leaf: '<g transform="translate(64 -8) scale(1.800) rotate(30 10 10)"><path d="' + LEAF + '" fill="#f97316"/><path d="M10 3 V18" stroke="#7c2d12" stroke-width="1"/></g>',
        moon: '<g transform="translate(82 14)"><circle r="17" fill="#fde68a"/><circle cx="-5" cy="-4" r="3" fill="#fbbf24" opacity=".7"/><circle cx="6" cy="5" r="4" fill="#fbbf24" opacity=".6"/></g>',
        fan: '<g transform="translate(84 74) rotate(20)"><path d="M0 10 V34" stroke="#d6a56b" stroke-width="5"/><circle r="17" fill="#38bdf8"/><path d="M-13 5 Q-6 -3 0 4 T13 3" stroke="#fff" stroke-width="3" fill="none"/></g>',
        scarf: '<g transform="translate(50 84)"><path d="M-33 -10 Q0 14 33 -10 L36 1 Q0 26 -36 1Z" fill="#38bdf8"/><path d="M14 8 L30 4 L36 30 L22 32Z" fill="#0ea5e9"/></g>',
    };
    const svgUri = (w, h, inner) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${inner}</svg>`)}")`;

    // ---------- what drifts down (canvas) ----------
    const heartP = typeof Path2D === 'function' ? new Path2D(HEART) : null, leafP = heartP && new Path2D(LEAF);
    const DRAW = {
        snow: (g, p) => { g.beginPath(); g.arc(0, 0, p.s * 0.32, 0, 7); g.fill(); },
        petal: (g, p) => { g.beginPath(); g.ellipse(0, 0, p.s * 0.6, p.s * 0.34 * (0.35 + 0.65 * Math.abs(Math.sin(p.f))), 0, 0, 7); g.fill(); },
        leaf: (g, p) => { const k = p.s / 13; g.scale(k * (0.3 + 0.7 * Math.abs(Math.sin(p.f))), k); g.translate(-10, -10); g.fill(leafP); },
        heart: (g, p) => { const k = p.s / 16; g.scale(k, k); g.translate(-10, -10); g.fill(heartP); },
        spark: (g, p) => { const a = p.s * 0.55 * (0.55 + 0.45 * Math.sin(p.f * 2)); g.globalAlpha *= 0.5 + 0.5 * Math.sin(p.f * 2); g.beginPath(); for (let i = 0; i < 8; i++) { const r = i % 2 ? a * 0.24 : a, t = (i * Math.PI) / 4; g.lineTo(Math.cos(t) * r, Math.sin(t) * r); } g.fill(); },
        bat: (g, p) => { const w = p.s * 1.1, f = Math.sin(p.f * 5) * 0.35; g.beginPath(); g.moveTo(0, 0.12 * w); g.quadraticCurveTo(-0.35 * w, -0.05 * w, -w, (f - 0.2) * w); g.quadraticCurveTo(-0.55 * w, 0.05 * w, -0.5 * w, 0.32 * w); g.quadraticCurveTo(-0.25 * w, 0.14 * w, 0, 0.42 * w); g.quadraticCurveTo(0.25 * w, 0.14 * w, 0.5 * w, 0.32 * w); g.quadraticCurveTo(0.55 * w, 0.05 * w, w, (f - 0.2) * w); g.quadraticCurveTo(0.35 * w, -0.05 * w, 0, 0.12 * w); g.fill(); },
    };
    /* New Year: fireworks instead of falling pieces. Each rocket climbs, opens into a ring of sparks that slow down,
       sink and go out; `size` 15 on the site, 20 in the opening. Few and faint enough to read over */
    function fireworks(n, size) {
        const R = Math.random, fs = [];
        const born = (w, h, wait) => ({ x: (0.06 + R() * 0.88) * w, y: (0.12 + R() * 0.42) * h, h0: h, r: size * (5 + R() * 5), c: S.dc[(R() * S.dc.length) | 0], c2: S.dc[(R() * S.dc.length) | 0], k: 16 + ((R() * 10) | 0), a: R() * 7, t: -wait });
        return { step(g, w, h, dt) {
            const want = Math.max(2, Math.round((n * w) / 1920));
            while (fs.length < want) fs.push(born(w, h, fs.length * 1.1));
            for (let i = 0; i < fs.length; i++) {
                const f = fs[i]; f.t += dt; if (f.t < 0) continue;
                const up = 0.9, life = 2.6;
                if (f.t < up) { // the climb: a short tail
                    const p = 1 - (1 - f.t / up) ** 2, y = f.h0 + (f.y - f.h0) * p, tail = 26 * (1 - f.t / up) + 4;
                    const l = g.createLinearGradient(0, y, 0, y + tail); l.addColorStop(0, f.c); l.addColorStop(1, 'transparent');
                    g.globalAlpha = 0.55; g.fillStyle = l; g.fillRect(f.x - 1, y, 2, tail); g.globalAlpha = 1; continue;
                }
                const t = f.t - up; if (t > life) { fs[i] = born(w, h, 0.4 + R() * 2.2); continue; }
                const o = Math.min(1, (life - t) / 1.5), at = (q, a, k) => [f.x + Math.cos(a) * f.r * k * (1 - Math.exp(-2.6 * q)), f.y + Math.sin(a) * f.r * k * (1 - Math.exp(-2.6 * q)) + 9 * q * q];
                g.lineCap = 'round';
                for (const [k, col, wd] of [[1, f.c, 2], [0.55, f.c2, 1.600]]) {
                    g.strokeStyle = col; g.lineWidth = (wd * size) / 15; g.globalAlpha = 0.85 * o;
                    g.beginPath();
                    for (let j = 0; j < f.k; j++) { const a = f.a + (j * Math.PI * 2) / f.k, p = at(Math.max(0, t - 0.16), a, k), e = at(t, a, k); g.moveTo(p[0], p[1]); g.lineTo(e[0], e[1] + 0.01); }
                    g.stroke();
                }
                if (t < 0.25) { g.globalAlpha = (1 - t / 0.25) * 0.8; g.fillStyle = '#fff'; g.beginPath(); g.arc(f.x, f.y, size * 0.35, 0, 7); g.fill(); }
                g.globalAlpha = 1;
            }
        } };
    }
    /* pieces of `kind` falling over a canvas; n for a 1920-wide window. Returns { step(ctx, w, h, dt) } */
    function drift(n, size) {
        if (S.drift === 'firework') return fireworks(n > 30 ? 9 : 4, size);
        const R = Math.random, ps = [];
        const born = (w, h, top) => ({ x: R() * w, y: top ? -20 : R() * h, s: size * (0.6 + R() * 0.8), v: 14 + R() * 22, a: R() * 7, w: (R() - 0.5) * 0.9, f: R() * 7, c: S.dc[(R() * S.dc.length) | 0], o: 0.35 + R() * 0.5 });
        return { step(g, w, h, dt) {
            const want = Math.max(8, Math.round((n * w) / 1920));
            while (ps.length < want) ps.push(born(w, h, false));
            for (let i = 0; i < ps.length; i++) {
                let p = ps[i];
                p.y += p.v * dt * (S.drift === 'spark' ? 0.45 : 1); p.a += p.w * dt; p.f += dt * 1.3; p.x += Math.sin(p.f * 0.7) * 10 * dt + (S.drift === 'bat' ? 26 * dt : 0);
                if (p.y > h + 20 || p.x > w + 40) p = ps[i] = born(w, h, true);
                g.save(); g.globalAlpha = p.o; g.fillStyle = p.c; g.translate(p.x, p.y); if (S.drift !== 'bat') g.rotate(p.a); DRAW[S.drift](g, p); g.restore();
            }
        } };
    }
    const lang = () => { let l = ''; try { l = localStorage.getItem('site_lang') || ''; } catch { /* the browser's */ } return l; };
    const greeting = (l) => { if (!S.hi) return ''; const y = now.getMonth() === 11 ? now.getFullYear() + 1 : now.getFullYear(); return (S.hi[l] || S.hi.en).replace('{y}', y); };
    window.siteSeason = off() && !ask ? null : { id: S.id, colors: S.dc, bg: S.bg, hat: HAT[S.hat], greeting, drift, still };

    // ---------- the site ----------
    let host = null, raf = 0, size = null;
    function wear() {
        if (host) return;
        const header = document.querySelector('.site-header'), logo = document.querySelector('.site-header .logo-icon svg');
        if (!header) return;
        host = document.createElement('div'); host.id = 'season'; host.setAttribute('aria-hidden', 'true');
        // two garlands lit in turn; every item hangs from the same wire
        const N = S.c.length, STEP = 46, W = STEP * N * 2;
        const wire = Array.from({ length: N * 2 }, (_, i) => `M${i * STEP} 1 Q${i * STEP + STEP / 2} 8 ${(i + 1) * STEP} 1`).join(' ');
        const row = (odd) => svgUri(W, 24, (odd ? '' : `<path d="${wire}" fill="none" stroke="rgba(255,255,255,.28)" stroke-width="1"/>`) + Array.from({ length: N * 2 }, (_, i) => (i % 2 === odd ? `<g transform="translate(${i * STEP + STEP / 2 - 9} 3) scale(.9)">${ITEM[S.item](S.c[i % N])}</g>` : '')).join(''));
        host.innerHTML = `<style>
            #season .ss-row { position: absolute; left: 0; right: 0; top: 100%; height: 24px; pointer-events: none; z-index: 3; background-repeat: repeat-x; background-position: 50% 0; }
            #season .ss-row.b { animation: ssTw 2.6s ease-in-out infinite; } #season .ss-row.a { animation: ssTw 2.6s ease-in-out -1.3s infinite; }
            @keyframes ssTw { 0%, 100% { filter: brightness(1.12); } 50% { filter: brightness(.68); } }
            #season-sky { position: fixed; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: -1; }
            .site-header .logo-icon, .site-header .logo-icon svg { overflow: visible; }
            @media (prefers-reduced-motion: reduce) { #season .ss-row { animation: none !important; } }
            @media (max-width: 640px) { #season .ss-row { height: 16px; background-size: auto 16px; } }
        </style><div class="ss-row a" style='background-image:${row(0)}'></div><div class="ss-row b" style='background-image:${row(1)}'></div>`;
        header.appendChild(host);
        if (logo) logo.insertAdjacentHTML('beforeend', `<g class="ss-hat" stroke="none" style="transform-origin:66px 16px;transform:scale(.85)">${HAT[S.hat]}</g>`);
        if (still) return;
        const cv = document.createElement('canvas'); cv.id = 'season-sky'; document.body.prepend(cv);
        const g = cv.getContext('2d'), D = drift(26, 15);
        let last = 0;
        size = () => { cv.width = innerWidth; cv.height = innerHeight; };
        size(); addEventListener('resize', size);
        // 30 pictures a second; nothing while the tab is hidden or a replay is open over the page
        const tick = (t) => { raf = requestAnimationFrame(tick); if (t - last < 32) return; const dt = Math.min(0.1, (t - last) / 1000); last = t; if (document.getElementById('rp-body')) return; g.clearRect(0, 0, cv.width, cv.height); D.step(g, cv.width, cv.height, dt); };
        raf = requestAnimationFrame(tick);
    }
    function bare() {
        cancelAnimationFrame(raf); if (size) removeEventListener('resize', size); size = null; if (host) host.remove(); host = null;
        document.getElementById('season-sky')?.remove(); document.querySelectorAll('.ss-hat').forEach((x) => x.remove());
    }
    // the switch in the 🎨 menu shows only while there is a season
    const sw = () => { const r = document.getElementById('season-switch'); if (r) { r.hidden = false; r.querySelector('input').checked = !off(); } };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', sw); else sw();
    window.siteSeasonSet = (on) => { try { if (on) localStorage.removeItem('site_season_off'); else localStorage.setItem('site_season_off', '1'); } catch { /* this visit only */ } if (on) wear(); else bare(); };
    if (window.siteSeason) { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wear); else wear(); }
})();
