/* The Discord bot's pictures, drawn on canvases in Cloudflare's browser (page: bot-card.html?job=<id>; server:
   worker/bot-cards.js, netlify/functions/_bot-cards.js). Two kinds of job:
   - top:     one banner a play, as an animated WebP: the map's cover fades in from the right, once, and stays.
              The numbers are there from the first frame, so it reads the same with animations switched off.
   - profile: five still pages (overview, statistics, top 200, mods and mappers, about).
   Standalone on purpose: none of the site's other scripts are loaded, the free browser minutes are few. */
(() => {
    const FONT = '"Space Grotesk","Noto Sans TC","Noto Sans CJK TC","Noto Sans JP","Noto Sans KR","Noto Sans",system-ui,sans-serif';
    const PINK = '#ff66aa', GOLD = '#ffd166', GREEN = '#8fe3b4', ROSE = '#f9a8d4';
    const GRADE = { XH: 'ssh', SSH: 'ssh', X: 'ss', SS: 'ss', SH: 'sh', S: 's', A: 'a', B: 'b', C: 'c', D: 'd' };
    const GRADES = ['ss', 'ssh', 's', 'sh', 'a', 'b', 'c', 'd'];
    const F = (n) => (n == null || !Number.isFinite(Number(n)) ? '—' : Math.round(n).toLocaleString('en-US'));
    // the order players write them in: HDDT, EZHD, HDHR…
    const ORDER = ['NF', 'EZ', 'HD', 'DT', 'NC', 'HT', 'DC', 'HR', 'SD', 'PF', 'FL'];
    const modOrder = (a) => [...a].sort((p, q) => (ORDER.indexOf(p) + 1 || 99) - (ORDER.indexOf(q) + 1 || 99));
    const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
    const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

    // one picture, or null; never keeps the drawing waiting for more than `ms`
    const img = (src, ms = 8000) => new Promise((ok) => {
        const i = new Image();
        const end = setTimeout(() => ok(null), ms);
        i.onload = () => { clearTimeout(end); ok(i); };
        i.onerror = () => { clearTimeout(end); ok(null); };
        i.src = src;
    });
    // the letters of a grade picture without the empty edge (SS is drawn lower than the others in its square), so all are one height
    const gradeCache = new Map();
    function gradeImg(k) {
        if (!gradeCache.has(k)) gradeCache.set(k, img(`/assets/discord-emoji/g_${k}.png`).then((i) => {
            if (!i) return null;
            const c = canvas(i.width, i.height), g = c.getContext('2d', { willReadFrequently: true });
            g.drawImage(i, 0, 0);
            const d = g.getImageData(0, 0, c.width, c.height).data;
            let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
            for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3] > 20) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
            if (x1 <= x0) return null;
            const o = canvas(x1 - x0 + 1, y1 - y0 + 1);
            o.getContext('2d').drawImage(c, -x0, -y0);
            return o;
        }));
        return gradeCache.get(k);
    }
    const modCache = new Map();
    const modImg = (m) => { const k = m.toLowerCase(); if (!modCache.has(k)) modCache.set(k, /^[a-z0-9]{2}$/.test(k) ? img(`/assets/discord-emoji/m_${k}.png`) : Promise.resolve(null)); return modCache.get(k); };
    const drawH = (g, im, cx, cy, h) => { if (im) { const w = (im.width / im.height) * h; g.drawImage(im, cx - w / 2, cy - h / 2, w, h); } };
    const drawCover = (g, im, x, y, w, h, at = 0.5) => { const k = Math.max(w / im.width, h / im.height); const iw = im.width * k, ih = im.height * k; g.drawImage(im, x + (w - iw) / 2, y + (h - ih) * at, iw, ih); };
    function T(g, s, x, y, size, weight, color, align = 'left', max = 0) {
        s = String(s);
        g.textAlign = align; g.textBaseline = 'alphabetic'; g.fillStyle = color;
        g.font = `${weight} ${size}px ${FONT}`;
        // too wide: smaller first, down to 70%, then cut with …
        while (max && g.measureText(s).width > max && size > 12) {
            const next = Math.max(12, size * Math.max(0.7, (max / g.measureText(s).width) * 0.98));
            if (next < size - 0.5 && !T.small) { T.small = true; size = next; g.font = `${weight} ${size}px ${FONT}`; continue; }
            const a = [...s]; while (a.length > 1 && g.measureText(`${a.join('')}…`).width > max) a.pop();
            s = `${a.join('')}…`; break;
        }
        T.small = false;
        g.fillText(s, x, y);
        return g.measureText(s).width;
    }

    /* --- WebP ----------------------------------------------------------- */
    const blobOf = (cv, q) => new Promise((ok, no) => cv.toBlob((b) => (b ? ok(b) : no(new Error('no picture'))), 'image/webp', q));
    const u32 = (n) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255], u24 = (n) => u32(n).slice(0, 3), cc4 = (s) => [...s].map((c) => c.charCodeAt(0));
    async function frameChunk(cv, q) {
        const b = new Uint8Array(await (await blobOf(cv, q)).arrayBuffer());
        for (let i = 12; i + 8 <= b.length;) {
            const id = String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]), n = b[i + 4] | (b[i + 5] << 8) | (b[i + 6] << 16) | (b[i + 7] << 24);
            if (id === 'VP8 ' || id === 'VP8L') return b.slice(i, i + 8 + n + (n & 1));
            i += 8 + n + (n & 1);
        }
        throw new Error('no WebP frame');
    }
    // frames: [canvas draw fn, ms]; plays once and stays on the last frame
    async function animate(cv, frames) {
        const parts = [], W = cv.width, H = cv.height;
        for (let i = 0; i < frames.length; i++) {
            frames[i][0]();
            const c = await frameChunk(cv, i === frames.length - 1 ? 0.9 : 0.66);
            parts.push(new Uint8Array([...cc4('ANMF'), ...u32(16 + c.length), ...u24(0), ...u24(0), ...u24(W - 1), ...u24(H - 1), ...u24(frames[i][1]), 2]), c);
        }
        const head = new Uint8Array([...cc4('VP8X'), ...u32(10), 2, 0, 0, 0, ...u24(W - 1), ...u24(H - 1), ...cc4('ANIM'), ...u32(6), 0x20, 0x14, 0x1a, 255, 1, 0]);
        const size = 4 + head.length + parts.reduce((s, p) => s + p.length, 0);
        return new Blob([new Uint8Array([...cc4('RIFF'), ...u32(size), ...cc4('WEBP')]), head, ...parts], { type: 'image/webp' });
    }

    /* --- /top: one banner ------------------------------------------------ */
    const BW = 1100, BH = 116;
    const PP_MODS = new Set(['EZ', 'HR', 'DT', 'NC', 'HT', 'DC', 'HD', 'FL', 'NF', 'SO']), NEUTRAL = new Set(['SD', 'PF', 'MR', 'CL', 'V2']);
    /* pp if it had been a full combo at the same accuracy, by the site's own pp function. null: can't be worked out
       (a convert, changed mod settings, mods it doesn't know, a map file that is gone) or not above the real pp. */
    async function fullCombo(r, mode) {
        const out = { isFc: !r.miss && r.perfect, fc: null };
        if (r.mods.some((m) => m === 'RX' || m === 'AP')) return { ...out, none: true }; // their pp is the private server's own
        if (mode === 'mania') return { isFc: !r.miss, fc: null, none: true };
        if (r.conv || r.custom || r.mods.some((m) => !PP_MODS.has(m) && !NEUTRAL.has(m))) return { ...out, isFc: !r.miss && (r.perfect || (r.max > 0 && r.combo >= r.max * 0.985)) };
        try {
            const ctl = new AbortController(); const end = setTimeout(() => ctl.abort(), 9000);
            // the header keeps the answer out of the Worker's KV cache: its free plan has few writes a day
            const res = await fetch(`/.netlify/functions/osu-pp?id=${r.bid}&acc=${r.acc.toFixed(2)}&mods=${r.mods.filter((m) => PP_MODS.has(m)).join('')}`, { headers: { Authorization: 'none' }, signal: ctl.signal });
            clearTimeout(end);
            if (!res.ok) return { ...out, isFc: !r.miss && (r.perfect || (r.max > 0 && r.combo >= r.max * 0.985)) };
            const j = await res.json(), v = Object.values(j.pp || {})[0];
            const max = j.maxCombo || r.max;
            // a dropped slider end or two is still a full combo
            out.isFc = !r.miss && (r.perfect || mode === 'taiko' || (max > 0 && r.combo >= max * 0.985));
            if (!out.isFc && v > r.pp) out.fc = v;
        } catch { out.isFc = !r.miss && r.perfect; }
        return out;
    }
    async function banner(r, mode) {
        const [cover, grade, fcp, ...mods] = await Promise.all([
            r.sid ? img(`/.netlify/functions/osu-cover?id=${r.sid}`) : null, gradeImg(GRADE[r.grade] || 'd'), fullCombo(r, mode), ...r.mods.slice(0, 6).map(modImg),
        ]);
        const strip = canvas(BW, BH), s = strip.getContext('2d');
        if (cover) {
            drawCover(s, cover, 0, 0, BW, BH, 0.4);
            const m = s.createLinearGradient(0, 0, BW, 0);
            m.addColorStop(0.08, 'rgba(0,0,0,0)'); m.addColorStop(0.42, 'rgba(0,0,0,.45)'); m.addColorStop(1, '#000');
            s.globalCompositeOperation = 'destination-in'; s.fillStyle = m; s.fillRect(0, 0, BW, BH);
        }
        const text = canvas(BW, BH), g = text.getContext('2d');
        g.shadowColor = 'rgba(0,0,0,.9)'; g.shadowBlur = 7;
        drawH(g, grade, 66, BH / 2, 66);
        let x = 122;
        r.mods.slice(0, 6).forEach((m, i) => {
            if (mods[i]) { g.drawImage(mods[i], x, BH / 2 - 26, 52, 52); x += 50; } else x += T(g, `+${m}`, x + 4, BH / 2 + 10, 26, 700, '#fff') + 12;
        });
        x += r.mods.length ? 16 : 4;
        T(g, `${r.acc.toFixed(2)}%`, x, 52, 33, 700, '#fff');
        const w = T(g, `${F(r.combo)}x`, x, 88, 26, 500, 'rgba(255,255,255,.85)');
        if (r.miss) T(g, `${F(r.miss)} miss`, x + w + 14, 88, 26, 700, '#ff9a9a');
        T(g, `${F(r.pp)}pp`, BW - 26, 58, 46, 700, GOLD, 'right');
        if (fcp.isFc) T(g, '✓ FULL COMBO', BW - 26, 92, 25, 700, ROSE, 'right');
        else if (!fcp.none) T(g, `FC ${fcp.fc ? `${F(fcp.fc)}pp` : '—'}`, BW - 26, 92, 25, 700, GREEN, 'right');
        const cv = canvas(BW, BH), o = cv.getContext('2d', { alpha: false });
        const shade = o.createLinearGradient(0, 0, BW, 0); shade.addColorStop(0.5, 'rgba(14,9,20,0)'); shade.addColorStop(0.85, 'rgba(14,9,20,.72)');
        const draw = (p) => {
            const e = 1 - (1 - clamp(p)) ** 3;
            o.globalAlpha = 1; o.fillStyle = '#1a1420'; o.fillRect(0, 0, BW, BH);
            o.globalAlpha = e; o.drawImage(strip, 60 * (1 - e), 0); o.globalAlpha = 1;
            o.fillStyle = shade; o.fillRect(0, 0, BW, BH);
            o.drawImage(text, 0, 0);
        };
        if (!cover) { draw(1); return blobOf(cv, 0.9); }
        const N = 11, frames = [];
        for (let i = 0; i <= N; i++) frames.push([() => draw(i / N), i === N ? 4000 : i === 0 ? 250 : 70]);
        return animate(cv, frames);
    }

    /* --- /profile: five pages -------------------------------------------- */
    // [zh, zh-Hans, en, ja, ko, de, es, fr, ru, pl]
    const LANGS = ['zh', 'zh-Hans', 'en', 'ja', 'ko', 'de', 'es', 'fr', 'ru', 'pl'];
    const W = {
        overview: ['總覽', '总览', 'Overview', '概要', '개요', 'Übersicht', 'Resumen', 'Aperçu', 'Обзор', 'Przegląd'],
        stats: ['統計', '统计', 'Statistics', '統計', '통계', 'Statistik', 'Estadísticas', 'Statistiques', 'Статистика', 'Statystyki'],
        mods: ['Mod 與譜師', 'Mod 与谱师', 'Mods & mappers', 'Mod とマッパー', '모드와 매퍼', 'Mods & Mapper', 'Mods y mappers', 'Mods et mappeurs', 'Моды и мапперы', 'Mody i mapperzy'],
        about: ['個人資料', '个人资料', 'About', 'プロフィール', '프로필', 'Über', 'Acerca de', 'À propos', 'О игроке', 'O graczu'],
        global: ['全球排名', '全球排名', 'Global rank', '世界ランク', '전체 순위', 'Weltrang', 'Puesto global', 'Rang mondial', 'Мировой ранг', 'Ranking globalny'],
        country: ['國家排名', '国家排名', 'Country rank', '国内ランク', '국내 순위', 'Landesrang', 'Puesto nacional', 'Rang national', 'Ранг в стране', 'Ranking krajowy'],
        acc: ['準確率', '准确率', 'Accuracy', '精度', '정확도', 'Genauigkeit', 'Precisión', 'Précision', 'Точность', 'Celność'],
        best: ['最高排名', '最高排名', 'Peak rank', '最高ランク', '최고 순위', 'Bester Rang', 'Mejor puesto', 'Meilleur rang', 'Лучший ранг', 'Najwyższy ranking'],
        plays: ['遊玩次數', '游玩次数', 'Play count', 'プレイ回数', '플레이 횟수', 'Spielanzahl', 'Partidas', 'Parties jouées', 'Игр сыграно', 'Liczba gier'],
        time: ['遊玩時間', '游玩时间', 'Play time', 'プレイ時間', '플레이 시간', 'Spielzeit', 'Tiempo jugado', 'Temps de jeu', 'Время игры', 'Czas gry'],
        level: ['等級', '等级', 'Level', 'レベル', '레벨', 'Level', 'Nivel', 'Niveau', 'Уровень', 'Poziom'],
        trend: ['近 90 天全球排名', '近 90 天全球排名', 'Global rank, last 90 days', '世界ランク（直近90日）', '최근 90일 전체 순위', 'Weltrang, letzte 90 Tage', 'Puesto global, últimos 90 días', 'Rang mondial, 90 derniers jours', 'Мировой ранг за 90 дней', 'Ranking globalny, ostatnie 90 dni'],
        only: ['只算 Top {n}', '只算 Top {n}', 'top {n} only', 'トップ{n}のみ', '상위 {n}개만', 'nur Top {n}', 'solo top {n}', 'top {n} seul', 'только топ-{n}', 'tylko top {n}'],
        rscore: ['Ranked 分數', 'Ranked 分数', 'Ranked score', 'ランクスコア', '랭크 점수', 'Ranked-Punkte', 'Puntuación ranked', 'Score classé', 'Рейтинговые очки', 'Wynik rankingowy'],
        tscore: ['總分', '总分', 'Total score', '合計スコア', '총점', 'Gesamtpunkte', 'Puntuación total', 'Score total', 'Всего очков', 'Łączny wynik'],
        hits: ['總打擊數', '总打击数', 'Total hits', '合計ヒット', '총 타격 수', 'Treffer gesamt', 'Golpes totales', 'Total de frappes', 'Всего попаданий', 'Łączne trafienia'],
        perplay: ['每次遊玩打擊', '每次游玩打击', 'Hits per play', '1プレイのヒット', '플레이당 타격', 'Treffer pro Spiel', 'Golpes por partida', 'Frappes par partie', 'Попаданий за игру', 'Trafienia na grę'],
        combo: ['最大 combo', '最大 combo', 'Max combo', '最大コンボ', '최대 콤보', 'Max. Combo', 'Combo máx.', 'Combo max', 'Макс. комбо', 'Maks. combo'],
        watched: ['重播被觀看', '回放被观看', 'Replays watched', 'リプレイ再生数', '리플레이 조회', 'Replays angesehen', 'Replays vistas', 'Replays vus', 'Просмотры реплеев', 'Obejrzane powtórki'],
        avgtime: ['平均每場時間', '平均每场时间', 'Time per play', '1プレイの時間', '플레이당 시간', 'Zeit pro Spiel', 'Tiempo por partida', 'Temps par partie', 'Время на игру', 'Czas na grę'],
        toppp: ['第一名 PP', '第一名 PP', 'Best play', 'ベストPP', '최고 PP', 'Bester Play', 'Mejor jugada', 'Meilleur score', 'Лучший результат', 'Najlepszy wynik'],
        bonus: ['Bonus PP', 'Bonus PP', 'Bonus PP', 'ボーナスPP', '보너스 PP', 'Bonus-PP', 'PP extra', 'PP bonus', 'Бонусные PP', 'Bonusowe PP'],
        medals: ['獎牌', '奖牌', 'Medals', 'メダル', '메달', 'Medaillen', 'Medallas', 'Médailles', 'Медали', 'Medale'],
        badges: ['徽章', '徽章', 'Badges', 'バッジ', '배지', 'Abzeichen', 'Insignias', 'Badges', 'Значки', 'Odznaki'],
        judge: ['判定分布', '判定分布', 'Judgements', '判定の内訳', '판정 분포', 'Wertungen', 'Juicios', 'Jugements', 'Попадания', 'Oceny trafień'],
        min: ['最低', '最低', 'Lowest', '最低', '최저', 'Min.', 'Mín.', 'Min.', 'Мин.', 'Min.'],
        avg: ['平均', '平均', 'Average', '平均', '평균', 'Schnitt', 'Media', 'Moyenne', 'Среднее', 'Średnia'],
        max: ['最高', '最高', 'Highest', '最高', '최고', 'Max.', 'Máx.', 'Max.', 'Макс.', 'Maks.'],
        stars: ['星數（無 Mod）', '星数（无 Mod）', 'Stars (no mods)', '星（Modなし）', '별 (모드 없음)', 'Sterne (ohne Mods)', 'Estrellas (sin mods)', 'Étoiles (sans mods)', 'Звёзды (без модов)', 'Gwiazdki (bez modów)'],
        length: ['長度（無 Mod）', '长度（无 Mod）', 'Length (no mods)', '長さ（Modなし）', '길이 (모드 없음)', 'Länge (ohne Mods)', 'Duración (sin mods)', 'Durée (sans mods)', 'Длина (без модов)', 'Długość (bez modów)'],
        spread: ['PP 分布（低 → 高）', 'PP 分布（低 → 高）', 'PP spread (low → high)', 'PP分布（低 → 高）', 'PP 분포 (낮음 → 높음)', 'PP-Verteilung (→ hoch)', 'Reparto de PP (→ alto)', 'Répartition PP (→ haut)', 'Разброс PP (→ больше)', 'Rozkład PP (→ więcej)'],
        modmost: ['最常用的 Mod', '最常用的 Mod', 'Most used mods', 'よく使うMod', '자주 쓰는 모드', 'Häufigste Mods', 'Mods más usados', 'Mods les plus joués', 'Частые моды', 'Najczęstsze mody'],
        modpp: ['最賺 PP 的 Mod', '最赚 PP 的 Mod', 'Most PP by mod', 'PPを稼ぐMod', 'PP를 많이 얻은 모드', 'Meiste PP nach Mod', 'Mods con más PP', 'Mods les plus rentables', 'Больше всего PP', 'Najwięcej PP'],
        mappers: ['最常打的譜師', '最常打的谱师', 'Most played mappers', 'よく遊ぶマッパー', '자주 한 매퍼', 'Häufigste Mapper', 'Mappers más jugados', 'Mappeurs favoris', 'Частые мапперы', 'Najczęstsi mapperzy'],
        joined: ['加入日期', '加入日期', 'Joined', '登録日', '가입일', 'Beigetreten', 'Se unió', 'Inscription', 'Регистрация', 'Dołączył(a)'],
        followers: ['追蹤者', '关注者', 'Followers', 'フォロワー', '팔로워', 'Follower', 'Seguidores', 'Abonnés', 'Подписчики', 'Obserwujący'],
        mapf: ['製圖追蹤者', '制图关注者', 'Mapping followers', 'マッピングフォロワー', '매핑 팔로워', 'Mapping-Follower', 'Seguidores de mapeo', 'Abonnés mapping', 'Подписчики на карты', 'Obserwujący mapy'],
        team: ['隊伍', '队伍', 'Team', 'チーム', '팀', 'Team', 'Equipo', 'Équipe', 'Команда', 'Drużyna'],
        supporter: ['支持者', '支持者', 'Supporter', 'サポーター', '서포터', 'Supporter', 'Supporter', 'Supporter', 'Саппортер', 'Supporter'],
        posts: ['論壇發文', '论坛发帖', 'Forum posts', 'フォーラム投稿', '포럼 글', 'Forenbeiträge', 'Mensajes en el foro', 'Messages du forum', 'Сообщения на форуме', 'Posty na forum'],
        title: ['稱號', '称号', 'Title', '称号', '칭호', 'Titel', 'Título', 'Titre', 'Титул', 'Tytuł'],
        names: ['以前的名字', '以前的名字', 'Former names', '以前の名前', '이전 이름', 'Frühere Namen', 'Nombres anteriores', 'Anciens noms', 'Прежние имена', 'Poprzednie nazwy'],
        lately: ['最近的徽章', '最近的徽章', 'Latest badges', '最近のバッジ', '최근 배지', 'Neueste Abzeichen', 'Insignias recientes', 'Derniers badges', 'Последние значки', 'Ostatnie odznaki'],
        h: ['{n} 小時', '{n} 小时', '{n} h', '{n} 時間', '{n}시간', '{n} Std.', '{n} h', '{n} h', '{n} ч', '{n} godz.'],
        s: ['{n} 秒', '{n} 秒', '{n} s', '{n} 秒', '{n}초', '{n} s', '{n} s', '{n} s', '{n} с', '{n} s'],
        nodata: ['沒有資料', '没有数据', 'No data', 'データなし', '데이터 없음', 'Keine Daten', 'Sin datos', 'Aucune donnée', 'Нет данных', 'Brak danych'],
    };
    const PW = 1200, PH = 675, K = 1.5, PAD = 36;
    async function profile(job, base) {
        const u = job.u, li = Math.max(0, LANGS.indexOf(job.lang));
        const w = (k, n) => (W[k] ? (W[k][li] || W[k][2]).replace('{n}', n) : k);
        const need = job.scores ? Promise.resolve(job.scores) : Promise.all([0, 100].map((o) => fetch(`${base('scores')}&o=${o}`).then((r) => (r.ok ? r.json() : [])).catch(() => []))).then(([a, b]) => [...a, ...b]);
        const [scores, avatar, cover, flag, ...gi] = await Promise.all([need, img(`${base('img')}&k=avatar`), job.cover ? img(`${base('img')}&k=cover`) : null,
            /^[A-Z]{2}$/.test(u.cc) ? new Promise((ok) => { const i = new Image(); i.crossOrigin = 'anonymous'; const z = setTimeout(() => ok(null), 4000); i.onload = () => { clearTimeout(z); ok(i); }; i.onerror = () => { clearTimeout(z); ok(null); }; i.src = `https://cdn.jsdelivr.net/gh/jdecked/twemoji@15.1.0/assets/72x72/${[...u.cc].map((c) => (0x1f1e6 + c.charCodeAt(0) - 65).toString(16)).join('-')}.png`; }) : null,
            ...GRADES.map(gradeImg)]);
        const L = scores.filter((x) => x && Number(x.pp) > 0);
        const miss = (x) => { const s = x.statistics || {}; return Number(s.count_miss ?? s.miss ?? 0) + (job.mode === 'fruits' ? Number(s.large_tick_miss || 0) : 0); };
        const modsOf = (x) => modOrder((x.mods || []).map((m) => (typeof m === 'string' ? m : m.acronym)).filter((m) => m && m !== 'CL')).join('') || 'NM';
        const wsum = L.reduce((n, x, i) => n + x.pp * 0.95 ** i, 0);
        const count = (f, v = () => 1) => { const m = {}; L.forEach((x, i) => { const k = f(x); if (k) m[k] = (m[k] || 0) + v(x, i); }); return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 7); };
        const inTop = GRADES.map((k) => L.filter((x) => GRADE[x.rank] === k).length);

        const cv = canvas(PW * K, PH * K), g = cv.getContext('2d', { alpha: false });
        const box = (x, y, bw, bh) => { g.fillStyle = 'rgba(16,10,22,.72)'; g.beginPath(); g.roundRect(x, y, bw, bh, 20); g.fill(); };
        const label = (s, x, y, max, align) => T(g, s, x, y, 20, 500, ROSE, align, max);
        function head(tab) {
            g.setTransform(K, 0, 0, K, 0, 0);
            g.fillStyle = '#18111f'; g.fillRect(0, 0, PW, PH);
            if (cover) {
                g.globalAlpha = 0.62; drawCover(g, cover, 0, 0, PW, 400, 0.35); g.globalAlpha = 1;
                const m = g.createLinearGradient(0, 0, 0, 400); m.addColorStop(0, 'rgba(24,17,31,.45)'); m.addColorStop(1, '#18111f'); g.fillStyle = m; g.fillRect(0, 0, PW, 401);
            }
            g.save(); g.beginPath(); g.roundRect(PAD, 28, 100, 100, 24); g.fillStyle = '#33263d'; g.fill(); g.clip(); if (avatar) drawCover(g, avatar, PAD, 28, 100, 100); g.restore();
            g.strokeStyle = '#f472b6'; g.lineWidth = 3; g.beginPath(); g.roundRect(PAD, 28, 100, 100, 24); g.stroke();
            g.shadowColor = 'rgba(0,0,0,.8)'; g.shadowBlur = 8;
            const tw = T(g, tab, PW - PAD, 82, 30, 700, ROSE, 'right');
            T(g, u.name, 158, 76, 48, 700, '#fff', 'left', PW - PAD - tw - 190);
            let x = 158;
            if (flag) { g.drawImage(flag, x, 88, 34, 34); x += 44; }
            T(g, [u.country, `${{ osu: 'osu!', taiko: 'osu!taiko', fruits: 'osu!catch', mania: 'osu!mania' }[job.mode]}${job.server ? ` (${job.server})` : ''}`, u.team].filter(Boolean).join(' · '), x, 114, 23, 500, 'rgba(255,255,255,.85)', 'left', PW - PAD - x);
            g.shadowBlur = 0;
        }
        // a box of label / value pairs, `n` to a row
        function facts(list, y, n = 4) {
            const rows = Math.ceil(list.length / n), rh = 84, cw = (PW - PAD * 2 - 40) / n;
            box(PAD, y, PW - PAD * 2, rows * rh + 20);
            list.forEach(([k, v, color], i) => {
                const x = PAD + 26 + (i % n) * cw, yy = y + 14 + Math.floor(i / n) * rh;
                label(k, x, yy + 24, cw - 16);
                T(g, v ?? '—', x, yy + 62, 34, 700, color || '#fff', 'left', cw - 16);
            });
            return y + rows * rh + 20;
        }
        function grades(list, y, note) {
            box(PAD, y, PW - PAD * 2, 128);
            const cw = (PW - PAD * 2 - 40) / 8;
            list.forEach((n, i) => { const x = PAD + 20 + cw * (i + 0.5); drawH(g, gi[i], x, y + (note ? 40 : 46), 50); T(g, F(n), x, y + (note ? 94 : 106), 27, 700, '#fff', 'center'); });
            if (note) { label(note, PAD + 20 + cw * 6.5, y + 120, cw * 3, 'center'); g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(PAD + 20 + cw * 5 - 1, y + 20, 2, 88); }
        }
        const big = (n) => (n == null ? '—' : n >= 1e12 ? `${(n / 1e12).toFixed(2)}T` : n >= 1e9 ? `${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : F(n));
        const pp = (n) => `${F(n)}pp`, rk = (n) => (n ? `#${F(n)}` : '—');
        const draw = {
            overview() {
                head(w('overview'));
                let y = facts([['PP', u.pp != null ? pp(u.pp) : '—', GOLD], [w('global'), rk(u.rank)], [w('country'), rk(u.crank)], [w('acc'), u.acc != null ? `${u.acc.toFixed(2)}%` : '—'],
                    [w('best'), rk(u.best)], [w('plays'), F(u.plays)], [w('time'), u.time != null ? w('h', F(u.time / 3600)) : '—'], [w('level'), u.lvl != null ? `${u.lvl}${u.lvlp != null ? ` (${u.lvlp}%)` : ''}` : '—']], 150);
                y += 14;
                const h = PH - 24 - 128 - 14 - y;
                box(PAD, y, PW - PAD * 2, h);
                label(w('trend'), PAD + 26, y + 32, 560);
                const v = u.hist;
                if (v.length > 3) {
                    const lo = Math.min(...v), hi = Math.max(...v), x0 = PAD + 26, x1 = PW - PAD - 150, y0 = y + 48, y1 = y + h - 20;
                    const px = (i) => x0 + (x1 - x0) * (i / (v.length - 1)), py = (n) => (hi === lo ? (y0 + y1) / 2 : y0 + (y1 - y0) * ((n - lo) / (hi - lo)));
                    g.beginPath(); v.forEach((n, i) => (i ? g.lineTo(px(i), py(n)) : g.moveTo(px(i), py(n))));
                    g.strokeStyle = PINK; g.lineWidth = 4; g.lineJoin = 'round'; g.stroke();
                    g.lineTo(x1, y1 + 8); g.lineTo(x0, y1 + 8); g.closePath();
                    const f = g.createLinearGradient(0, y0, 0, y1); f.addColorStop(0, 'rgba(255,102,170,.35)'); f.addColorStop(1, 'rgba(255,102,170,0)'); g.fillStyle = f; g.fill();
                    T(g, `#${F(lo)}`, PW - PAD - 22, hi === lo ? (y0 + y1) / 2 + 7 : y0 + 10, 20, 700, '#fff', 'right');
                    if (hi !== lo) T(g, `#${F(hi)}`, PW - PAD - 22, y1 + 6, 20, 500, 'rgba(255,255,255,.7)', 'right');
                } else T(g, w('nodata'), PW / 2, y + h / 2 + 14, 24, 500, 'rgba(255,255,255,.6)', 'center');
                grades([...u.grades, ...(L.length ? inTop.slice(5) : [null, null, null])], PH - 24 - 128, w('only', L.length || 200));
            },
            stats() {
                head(w('stats'));
                let y = facts([[w('rscore'), big(u.ranked)], [w('tscore'), big(u.total)], [w('hits'), big(u.hits)], [w('perplay'), u.hits && u.plays ? F(u.hits / u.plays) : '—'],
                    [w('combo'), u.combo != null ? `${F(u.combo)}x` : '—'], [w('watched'), F(u.watched)], [w('avgtime'), u.time && u.plays ? w('s', F(u.time / u.plays)) : '—'], [w('toppp'), L.length ? pp(L[0].pp) : '—', GOLD],
                    [w('bonus'), L.length && u.pp && !job.server ? pp(Math.max(0, u.pp - wsum)) : '—', GOLD], ['Kudosu', F(u.kudosu)], [w('badges'), F(u.badges)], [w('medals'), F(u.medals)]], 150);
                y += 18;
                box(PAD, y, PW - PAD * 2, PH - 24 - y);
                label(w('judge'), PAD + 26, y + 36, 500);
                const H = [['300', u.h[0], '#5fb4ff'], ['100', u.h[1], '#6ddc8b'], ['50', u.h[2], GOLD], ['Miss', u.h[3], '#ef4444']].filter((x) => x[1] != null), sum = H.reduce((n, x) => n + x[1], 0);
                if (!sum) { T(g, w('nodata'), PW / 2, y + 110, 24, 500, 'rgba(255,255,255,.6)', 'center'); return; }
                const bw = PW - PAD * 2 - 52; let x = PAD + 26;
                g.save(); g.beginPath(); g.roundRect(x, y + 56, bw, 28, 14); g.clip();
                H.forEach(([, n, c]) => { g.fillStyle = c; g.fillRect(x, y + 56, (n / sum) * bw + 1, 28); x += (n / sum) * bw; }); g.restore();
                H.forEach(([k, n, c], i) => {
                    const xx = PAD + 26 + i * (bw / 4);
                    g.fillStyle = c; g.beginPath(); g.roundRect(xx, y + 107, 18, 18, 5); g.fill();
                    T(g, `${k}  ${((n / sum) * 100).toFixed(1)}%`, xx + 28, y + 125, 25, 700, '#fff', 'left', bw / 4 - 36); T(g, F(n), xx + 28, y + 153, 20, 500, 'rgba(255,255,255,.75)', 'left', bw / 4 - 36);
                });
            },
            top() {
                head(`Top ${L.length || 200}`);
                const y = 150, h = 344, lw = 660;
                box(PAD, y, lw, h); box(PAD + lw + 18, y, PW - PAD * 2 - lw - 18, h);
                if (!L.length) { T(g, w('nodata'), PW / 2, y + h / 2, 26, 500, 'rgba(255,255,255,.6)', 'center'); return; }
                const st = (f, s) => { const a = L.map(f).map(Number).filter((n) => Number.isFinite(n)); return a.length ? [Math.min(...a), a.reduce((p, q) => p + q, 0) / a.length, Math.max(...a)].map(s) : ['—', '—', '—']; };
                const f2 = (n) => n.toFixed(2), tm = (n) => `${Math.floor(Math.round(n) / 60)}:${String(Math.round(n) % 60).padStart(2, '0')}`;
                const rows = [['PP', ...st((x) => x.pp, F)], [w('acc'), ...st((x) => x.accuracy * 100, (n) => `${f2(n)}%`)], ['Combo', ...st((x) => x.max_combo, F)], ['Miss', ...st(miss, (n) => (Number.isInteger(n) ? F(n) : n.toFixed(1)))],
                    [w('stars'), ...st((x) => x.beatmap && x.beatmap.difficulty_rating, f2)], [w('length'), ...st((x) => x.beatmap && x.beatmap.total_length, tm)]];
                const cx = [PAD + 376, PAD + 508, PAD + lw - 26];
                ['min', 'avg', 'max'].forEach((k, i) => label(w(k), cx[i], y + 40, 124, 'right'));
                rows.forEach((r, i) => { const yy = y + 86 + i * 47; T(g, r[0], PAD + 26, yy, 25, 500, 'rgba(255,255,255,.85)', 'left', 232); r.slice(1).forEach((v, k) => T(g, v, cx[k], yy, 26, k === 1 ? 700 : 500, i === 0 ? GOLD : '#fff', 'right', 122)); });
                const x0 = PAD + lw + 44, bw = PW - PAD * 2 - lw - 70, lo = L[L.length - 1].pp, hi = L[0].pp, bin = Array(14).fill(0);
                L.forEach((x) => bin[Math.min(13, Math.max(0, Math.floor(((x.pp - lo) / (hi - lo + 1e-9)) * 14)))]++);
                label(w('spread'), x0, y + 40, bw);
                const bm = Math.max(...bin), bh = h - 118;
                const f = g.createLinearGradient(0, y + 60, 0, y + 60 + bh); f.addColorStop(0, PINK); f.addColorStop(1, '#a855f7'); g.fillStyle = f;
                bin.forEach((n, i) => { const hh = Math.max(3, (n / bm) * bh); g.beginPath(); g.roundRect(x0 + (i * bw) / 14, y + 60 + bh - hh, bw / 14 - 6, hh, [5, 5, 0, 0]); g.fill(); });
                T(g, F(lo), x0, y + h - 22, 20, 700, GOLD); T(g, F(hi), x0 + bw - 6, y + h - 22, 20, 700, GOLD, 'right');
                grades(inTop, PH - 24 - 128, '');
            },
            mods() {
                head(w('mods'));
                const y = 150, h = PH - 24 - y, cw = (PW - PAD * 2 - 36) / 3;
                [[w('modmost'), count(modsOf), (n) => `×${F(n)}`], [w('modpp'), count(modsOf, (x, i) => x.pp * 0.95 ** i), pp], [w('mappers'), count((x) => x.beatmapset && x.beatmapset.creator), (n) => `×${F(n)}`]].forEach(([k, list, f], i) => {
                    const x = PAD + i * (cw + 18);
                    box(x, y, cw, h); label(k, x + 24, y + 42, cw - 48);
                    if (!list.length) T(g, w('nodata'), x + cw / 2, y + h / 2, 24, 500, 'rgba(255,255,255,.6)', 'center');
                    const top = list.length ? list[0][1] : 1;
                    list.forEach(([name, n], r) => {
                        const yy = y + 92 + r * 57;
                        g.font = `700 25px ${FONT}`; const vw = g.measureText(f(n)).width;
                        T(g, name, x + 24, yy, 26, 700, '#fff', 'left', cw - 48 - vw - 14); T(g, f(n), x + cw - 24, yy, 25, 700, i === 1 ? GOLD : '#fff', 'right');
                        g.fillStyle = 'rgba(255,255,255,.12)'; g.beginPath(); g.roundRect(x + 24, yy + 12, cw - 48, 6, 3); g.fill();
                        g.fillStyle = i === 1 ? GOLD : PINK; g.beginPath(); g.roundRect(x + 24, yy + 12, Math.max(6, (cw - 48) * (n / top)), 6, 3); g.fill();
                    });
                });
            },
            about() {
                head(w('about'));
                const y = facts([[w('joined'), u.joined || '—'], [w('medals'), F(u.medals)], [w('badges'), F(u.badges)], [w('followers'), F(u.followers)], [w('mapf'), F(u.mapf)], [w('team'), u.team || '—'], [w('supporter'), u.supporter == null ? '—' : u.supporter ? '♥'.repeat(Math.min(3, u.supporter)) : '—', ROSE], [w('posts'), F(u.posts)]], 150) + 18;
                const h = PH - 24 - y, lw = 420, rx = PAD + lw + 18, rw = PW - PAD - rx;
                box(PAD, y, lw, h); box(rx, y, rw, h);
                label(w('title'), PAD + 26, y + 40, lw - 52); T(g, u.title || '—', PAD + 26, y + 78, 28, 700, '#fff', 'left', lw - 52);
                label(w('names'), PAD + 26, y + 130, lw - 52);
                const names = u.names.length ? u.names : ['—'];
                names.slice(0, 3).forEach((n, i) => T(g, i === 2 && names.length > 3 ? `${n} +${names.length - 3}` : n, PAD + 26, y + 168 + i * 38, 28, 700, '#fff', 'left', lw - 52));
                label(w('lately'), rx + 26, y + 40, rw - 52);
                if (!u.badge.length) T(g, '—', rx + 26, y + 82, 28, 700, '#fff');
                u.badge.forEach((b, i) => { const yy = y + 88 + i * 50; T(g, b.y, rx + rw - 26, yy, 21, 500, 'rgba(255,255,255,.6)', 'right'); g.fillStyle = GOLD; g.beginPath(); g.arc(rx + 34, yy - 8, 6, 0, 7); g.fill(); T(g, b.d, rx + 52, yy, 25, 700, '#fff', 'left', rw - 150); });
            },
        };
        return async (tab) => { draw[tab](); return blobOf(cv, 0.92); };
    }

    /* --- the job --------------------------------------------------------- */
    async function run() {
        const id = new URLSearchParams(location.search).get('job') || '';
        const base = (what) => `/bot-card/${what}?job=${encodeURIComponent(id)}`;
        const root = document.getElementById('bot-card');
        const r = await fetch(base('job'));
        if (!r.ok) throw new Error(`job ${r.status}`);
        const job = await r.json();
        await Promise.all([500, 700].map((k) => document.fonts.load(`${k} 26px "Space Grotesk"`))).catch(() => null);
        const put = async (file, blob) => {
            const i = new Image(); i.src = URL.createObjectURL(blob); i.title = `${file} ${Math.round(blob.size / 1024)} KB`; root.appendChild(i);
            const res = await fetch(`${base('put')}&f=${encodeURIComponent(file)}`, { method: 'POST', headers: { 'Content-Type': 'image/webp' }, body: blob });
            if (!res.ok) throw new Error(`put ${res.status}`);
        };
        const done = (last) => fetch(`${base('done')}${last ? '&last=1' : ''}`, { method: 'POST' }).catch(() => null);
        let bad = 0;
        if (job.kind === 'top') {
            await Promise.all(job.rows.map((s) => banner(s, job.mode).then((b) => put(s.file, b)).catch((e) => { bad++; console.error('banner', s.id, e); })));
            await done(true);
        } else {
            const draw = await profile(job, base);
            // the page asked for first, shown at once; then the others, for the buttons
            for (let i = 0; i < job.tabs.length; i++) {
                try { await put(job.tabs[i].file, await draw(job.tabs[i].k)); } catch (e) { bad++; console.error('page', job.tabs[i].k, e); }
                if (i === 0) await done(true);
            }
        }
        return bad;
    }
    run().then((bad) => { document.getElementById('bot-card').dataset.ready = bad ? 'part' : '1'; })
        .catch(async (e) => {
            console.error('bot card failed:', e);
            // the message goes back to plain text
            await fetch(`/bot-card/done?job=${encodeURIComponent(new URLSearchParams(location.search).get('job') || '')}&last=1`, { method: 'POST' }).catch(() => null);
            document.getElementById('bot-card').dataset.ready = 'error'; });
})();
