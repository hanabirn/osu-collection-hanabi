/* ===== Opening animation (B 四模式, about 4 s, with sound) =====
   Runs from a plain <script> at the top of <body>, before the rest of the page is parsed, so the
   site never flashes underneath. Once per browser tab (sessionStorage), so the desktop app gets it at
   every launch and the website once per tab. A click or any key skips it.
   A background tab plays it when first shown. Not played: with reduced motion, inside an iframe, for a /?render= recording
   (js/replay/render-job.js) or in an automated browser. The page underneath keeps loading meanwhile. */
(function () {
    const KEY = 'site_intro_seen';
    const SEASON = window.siteSeason || null; // js/season.js: background, sparks, the logo's thing and a greeting
    const IN3D = SEASON && ['newyear', 'xmas', 'lunar', 'valentine', 'halloween', 'midautumn'].includes(SEASON.id); // holidays: the 3D opening (js/intro3d.js); every other day and season 2D
    const DEMO = /[?&]introdemo=[12]/.test(location.search); // the preview page of the seasons: in a frame, silent (=2: with sound), every time
    if (DEMO) { if (document.body) play(); return; }
    try {
        if (sessionStorage.getItem(KEY)) return;
        if (window.top !== window) return;
        if (navigator.webdriver) return;
        if (/[?&]render=/.test(location.search)) return;
        if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        if (!document.body || !Element.prototype.animate) return;
    } catch { return; } // storage blocked: no intro rather than one on every page load

    // A tab opened in the background (or the app starting behind other windows) plays it when first shown.
    if (document.visibilityState === 'visible') play();
    else {
        const onShow = () => { if (document.visibilityState !== 'visible') return; document.removeEventListener('visibilitychange', onShow); play(); };
        document.addEventListener('visibilitychange', onShow);
    }

    function play() {
        try { if (!DEMO) { if (sessionStorage.getItem(KEY)) return; sessionStorage.setItem(KEY, '1'); } } catch { return; }

        // the subtitle in the visitor's language (the i18n files load later)
        const SUB = {
            zh: 'osu! 收藏・成績・重播', 'zh-Hans': 'osu! 收藏・成绩・重播', en: 'osu! collections · scores · replays',
            ja: 'osu! コレクション・スコア・リプレイ', ko: 'osu! 컬렉션 · 기록 · 리플레이', de: 'osu!-Sammlungen · Scores · Replays',
            es: 'osu!: colecciones · puntuaciones · repeticiones', fr: 'osu! : collections · scores · replays', ru: 'osu!: коллекции · результаты · реплеи',
            pl: 'kolekcje osu! · wyniki · powtórki',
        };
        let lang = '';
        try { lang = localStorage.getItem('site_lang') || ''; } catch { /* ignore */ }
        if (!SUB[lang]) { const n = (navigator.language || 'zh').toLowerCase(); lang = n.startsWith('zh') ? (/cn|sg|hans/.test(n) ? 'zh-Hans' : 'zh') : SUB[n.slice(0, 2)] ? n.slice(0, 2) : 'en'; }

        // the site's own mode icons (assets/icons/mode-*.svg)
        const ICONS = [
            '<svg viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="7"><circle cx="50" cy="50" r="41"/><circle cx="50" cy="50" r="22" fill="currentColor" stroke="none"/></svg>',
            '<svg viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="6"><circle cx="50" cy="50" r="41"/><circle cx="50" cy="50" r="29"/><line x1="50" y1="21" x2="50" y2="79"/></svg>',
            '<svg viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="6"><circle cx="50" cy="50" r="41"/><circle cx="50" cy="38" r="7" fill="currentColor" stroke="none"/><circle cx="38" cy="60" r="5.5" fill="currentColor" stroke="none"/><circle cx="62" cy="60" r="5.5" fill="currentColor" stroke="none"/></svg>',
            '<svg viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="6"><circle cx="50" cy="50" r="41"/><rect x="31" y="39" width="8" height="22" rx="4" fill="currentColor" stroke="none"/><rect x="42" y="31" width="8" height="38" rx="4" fill="currentColor" stroke="none"/><rect x="53" y="31" width="8" height="38" rx="4" fill="currentColor" stroke="none"/><rect x="64" y="39" width="8" height="22" rx="4" fill="currentColor" stroke="none"/></svg>',
        ];
        const css = `
    #site-intro { position: fixed; inset: 0; z-index: 2147483000; display: grid; place-items: center; cursor: pointer;
      background: radial-gradient(70% 60% at 50% 45%, ${SEASON ? `${SEASON.bg[0]} 0%, ${SEASON.bg[1]} 70%` : '#241c22 0%, #1b171a 60%, #141013 100%'}); color: var(--pink, #f472b6);
      -webkit-user-select: none; user-select: none; }
    #site-intro canvas { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
    #site-intro .si-modes { position: absolute; top: 50%; left: 50%; display: flex; gap: 28px; transform: translate(-50%, -50%); }
    #site-intro .si-modes svg { width: 64px; height: 64px; transform: scale(0); }
    #site-intro .si-stage { position: relative; display: flex; flex-direction: column; align-items: center; gap: 18px; opacity: 0; }
    #site-intro .si-logo { width: 150px; height: 150px; overflow: visible; }
    #site-intro .si-logo circle { stroke-dasharray: 258; stroke-dashoffset: 258; }
    #site-intro .si-logo text { opacity: 0; }
    #site-intro .si-name { display: flex; font: 800 46px/1 var(--font-display, "Space Grotesk"), system-ui, sans-serif; color: #fff; letter-spacing: .02em; }
    #site-intro .si-name span { display: inline-block; opacity: 0; }
    #site-intro .si-sub { margin-top: -6px; font: 600 15px/1.3 system-ui, "Segoe UI", "Microsoft JhengHei", sans-serif; color: rgba(255,255,255,.62); letter-spacing: .04em; opacity: 0; text-align: center; padding: 0 16px; }
    #site-intro .si-hi { margin-top: 2px; font: 700 21px/1.3 system-ui, "Segoe UI", "Microsoft JhengHei", sans-serif; color: ${SEASON ? SEASON.colors[0] : '#fff'}; letter-spacing: .06em; opacity: 0; text-align: center; padding: 0 16px; }
    #site-intro.si-out { transition: opacity .33s ease, filter .33s ease; opacity: 0; filter: blur(6px); pointer-events: none; }
    #site-intro.si-skip { transition: opacity .18s ease; opacity: 0; } /* keeps catching the pointer so the skip click never lands on the page */
    #site-intro .si-gl { opacity: 0; transition: opacity .2s; }
    #site-intro.si-3d .si-gl { opacity: 1; }
    #site-intro.si-wait .si-modes, #site-intro.si-3d .si-modes, #site-intro.si-3d .si-logo, #site-intro.si-3d .si-name { display: none; }
    #site-intro.si-3d .si-hi { font-size: 26px; }
    #site-intro.si-3d .si-stage { position: absolute; left: 0; right: 0; gap: 8px; padding: 0 12px; }
    @media (max-width: 600px) {
      #site-intro .si-modes { gap: 16px; } #site-intro .si-modes svg { width: 48px; height: 48px; }
      #site-intro .si-logo { width: 120px; height: 120px; } #site-intro .si-name { font-size: 38px; }
    }`;
        const el = document.createElement('div');
        el.id = 'site-intro';
        el.setAttribute('aria-hidden', 'true');
        el.innerHTML = `<style>${css}</style><canvas></canvas><div class="si-modes">${ICONS.join('')}</div>
    <div class="si-stage"><svg class="si-logo" viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="6"><circle cx="50" cy="50" r="41" transform="rotate(-90 50 50)"/><text x="50" y="59" text-anchor="middle" font-family="'Segoe UI','Trebuchet MS',sans-serif" font-weight="700" font-size="26" fill="currentColor" stroke="none">osu!</text>${SEASON ? `<g class="si-hat" stroke="none" style="opacity:0">${SEASON.hat}</g>` : ''}</svg>
    <div class="si-name">${[...'Hanabi'].map((c) => `<span>${c}</span>`).join('')}</div><div class="si-sub"></div>${SEASON && SEASON.greeting(lang) ? '<div class="si-hi"></div>' : ''}</div>`;
        el.querySelector('.si-sub').textContent = SUB[lang];
        const hi = el.querySelector('.si-hi');
        if (hi) hi.textContent = SEASON.greeting(lang);
        document.body.prepend(el);

        // The whole intro runs at this share of the times written below (shortened 2026-12-10: 0.6 = about 2.5 s in all);
        // the sound plays faster by the same amount (pitch kept), so its hits stay on the beats.
        const K = 0.6;
        const anims = [];
        const A = (node, frames, opt) => { anims.push(node.animate(frames, { fill: 'forwards', easing: 'cubic-bezier(.2,.8,.2,1)', ...opt, delay: (opt.delay || 0) * K, duration: opt.duration * K })); };
        const icons = [...el.querySelectorAll('.si-modes svg')];
        const stage = el.querySelector('.si-stage');
        const logo = el.querySelector('.si-logo');
        const gap = innerWidth <= 600 ? 64 : 92; // icon width + gap: how far each icon travels to the middle

        // sparks and a shock ring when the logo lands (canvas)
        const cv = el.querySelector('canvas');
        const ctx = cv.getContext('2d');
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; ctx.scale(dpr, dpr);
        const pink = getComputedStyle(el).color;
        const COLORS = SEASON ? [...SEASON.colors, pink, '#ffffff'] : [pink, '#f9a8d4', '#c084fc', '#fcd34d', '#ffffff'];
        const fall = SEASON ? SEASON.drift(46, 20) : null;
        let lastT = 0;
        let parts = [];
        let shock = null;
        let raf = 0;
        const tick = (now) => {
            ctx.clearRect(0, 0, innerWidth, innerHeight);
            if (fall) { fall.step(ctx, innerWidth, innerHeight, Math.min(0.05, (now - (lastT || now)) / 1000) * 2.5); lastT = now; }
            if (shock) {
                shock.r += (shock.max - shock.r) * 0.09; shock.life -= 0.03;
                if (shock.life <= 0) shock = null;
                else { ctx.globalAlpha = shock.life; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(shock.x, shock.y, shock.r, 0, 7); ctx.stroke(); }
            }
            parts = parts.filter((p) => p.life > 0);
            for (const p of parts) {
                p.x += p.vx; p.y += p.vy; p.vx *= 0.955; p.vy = p.vy * 0.955 + 0.05; p.life -= 0.012;
                ctx.globalAlpha = Math.max(0, p.life); ctx.fillStyle = p.c;
                ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
            }
            ctx.globalAlpha = 1;
            raf = fall || parts.length || shock ? requestAnimationFrame(tick) : 0;
        };
        const land = () => {
            const r = logo.getBoundingClientRect();
            const x = r.left + r.width / 2, y = r.top + r.height / 2;
            for (let i = 0; i < 96; i++) {
                const a = (i / 96) * Math.PI * 2 + Math.random() * 0.2, sp = 6 * (0.5 + Math.random() * 0.6);
                parts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1, c: COLORS[i % COLORS.length], r: 1.5 + Math.random() * 1.8 });
            }
            shock = { x, y, r: r.width / 2, max: r.width * 1.6, life: 0.9 };
            if (!raf) raf = requestAnimationFrame(tick);
        };

        // The sound (assets/osu-resources/intro.mp3) has its hits on the same beats as the animation:
        // the four modes at 0.25 / 0.55 / 0.85 / 1.15 s, the logo at 1.95 s, the name's letters from 2.35 s.
        // It follows the site's preview volume. A browser may refuse sound before the first click: then the
        // animation runs silent (the desktop app allows it).
        let vol = NaN;
        try { vol = parseFloat(localStorage.getItem('osu_preview_volume')); } catch { /* ignore */ }
        if (!(vol >= 0 && vol <= 1)) vol = 0.5;
        vol = vol * vol; // the slider's position as the ear hears it (osuVolumeCurve in js/osu.js)
        let audio = null;
        if (vol > 0 && !/introdemo=1/.test(location.search)) { audio = new Audio('/assets/osu-resources/intro.mp3'); audio.volume = vol; audio.preload = 'auto'; audio.preservesPitch = true; audio.playbackRate = 1 / K; }

        let done = false;
        let three = null;
        const timers = [];
        const later = (fn, ms) => timers.push(setTimeout(fn, ms * K));
        const run = () => {
            if (done) return;
            el.dataset.start = String(Date.now()); // when the beat starts (tests line a recording up with the sound)
            el.dataset.sound = audio ? '1' : '0';
            if (three) {
                el.classList.add('si-3d');
                three.start(stage);
                A(stage, [{ opacity: 0 }, { opacity: 1 }], { delay: 2850, duration: 450 });
                A(el.querySelector('.si-sub'), [{ opacity: 0 }, { opacity: 1 }], { delay: 2850, duration: 450 });
                if (hi) A(hi, [{ opacity: 0, transform: 'scale(.8)' }, { opacity: 1, transform: 'none' }], { delay: 2950, duration: 420 });
                if (!DEMO) later(() => finish('si-out'), 6000); // 3.6 s in all: time to see the fireworks
                return;
            }
            // 1. the four modes pop in on the beat (the pop peaks just after the hit sound)
            icons.forEach((s, i) => A(s, [{ transform: 'scale(0)' }, { transform: 'scale(1.18)', offset: 0.4 }, { transform: 'scale(1)' }], { delay: 210 + i * 300, duration: 320 }));
            // 2. they gather into the middle and fade, the logo lands with a burst
            icons.forEach((s, i) => A(s, [{ transform: 'scale(1)', opacity: 1 }, { transform: `translateX(${(1.5 - i) * gap}px) scale(.4)`, opacity: 0 }], { delay: 1500, duration: 440, easing: 'cubic-bezier(.6,0,.4,1)' }));
            A(stage, [{ opacity: 0 }, { opacity: 1 }], { delay: 1880, duration: 160 });
            A(logo, [{ transform: 'scale(.7)' }, { transform: 'scale(1.1)', offset: 0.35 }, { transform: 'scale(1)' }], { delay: 1900, duration: 520 });
            later(land, 1950);
            // 3. the ring draws itself, osu! appears, then the name letter by letter and the subtitle
            A(logo.querySelector('circle'), [{ strokeDashoffset: 258 }, { strokeDashoffset: 0 }], { delay: 1950, duration: 650 });
            A(logo.querySelector('text'), [{ opacity: 0 }, { opacity: 1 }], { delay: 2150, duration: 300 });
            el.querySelectorAll('.si-name span').forEach((s, i) => A(s, [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { delay: 2330 + i * 70, duration: 380 }));
            if (SEASON) A(logo.querySelector('.si-hat'), [{ opacity: 0, transform: 'translateY(-26px)' }, { opacity: 1, transform: 'translateY(4px)', offset: 0.6 }, { opacity: 1, transform: 'none' }], { delay: 2450, duration: 420 });
            if (hi) A(hi, [{ opacity: 0, transform: 'scale(.8)' }, { opacity: 1, transform: 'none' }], { delay: 2950, duration: 420 });
            if (fall && !raf) raf = requestAnimationFrame(tick);
            A(el.querySelector('.si-sub'), [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { delay: 2850, duration: 450 });
            if (!DEMO) later(() => finish('si-out'), hi ? 4400 : 3650); // a moment more to read the greeting
        };
        // start together with the sound; without it after a short wait at most
        let started = false;
        const start = (withSound) => {
            if (started || done) return;
            started = true;
            if (!withSound && audio) { audio.pause(); audio = null; }
            run();
        };
        const begin = () => {
            el.classList.remove('si-wait');
            if (done || started) return;
            if (audio) {
                audio.play().then(() => start(true), () => start(false));
                timers.push(setTimeout(() => start(false), 900));
            } else start(false);
        };
        // holidays: give the 3D opening 1.8 s to arrive; later than that (or no WebGL) the 2D one plays
        if (IN3D) {
            el.classList.add('si-wait');
            let late = false;
            timers.push(setTimeout(() => { late = true; begin(); }, 1800));
            const y = new Date(); // 12-31 already shows the new year
            import(new URL('/js/intro3d.js', location.origin).href)
                .then((m) => m.prepare(el, { season: SEASON.id, colors: SEASON.colors, bg: SEASON.bg[0], year: String(y.getMonth() === 11 ? y.getFullYear() + 1 : y.getFullYear()) }))
                .then((x) => { if (late || done) x.stop(); else { three = x; begin(); } }, (e) => { console.warn('intro3d', e); begin(); });
        } else begin();

        const finish = (cls) => {
            if (done) return;
            done = true;
            timers.forEach(clearTimeout);
            removeEventListener('keydown', onKey, true);
            el.classList.add(cls);
            if (audio && cls === 'si-skip') {
                // fade the sound out with the picture
                const a = audio, v0 = a.volume, t0 = performance.now();
                const iv = setInterval(() => { const k = (performance.now() - t0) / 180; if (k >= 1) { clearInterval(iv); a.pause(); } else a.volume = v0 * (1 - k); }, 20);
            }
            setTimeout(() => { cancelAnimationFrame(raf); anims.forEach((a) => a.cancel()); el.remove(); if (three) three.stop(); }, cls === 'si-skip' ? 200 : 360);
        };
        const onKey = () => finish('si-skip');
        el.addEventListener('pointerdown', (e) => { e.preventDefault(); finish('si-skip'); });
        addEventListener('keydown', onKey, true);
    }
})();
