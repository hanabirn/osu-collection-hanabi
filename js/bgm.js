'use strict';
/* Background music from the visitor's OWN osu! Songs folder, the way osu!'s
   main menu plays one song after another. Nothing is uploaded and nothing is
   streamed from us: the browser reads the files on the visitor's computer.

   Getting at the folder: osu!stable keeps Songs under %LOCALAPPDATA%\osu!,
   and Chrome refuses a website a folder handle anywhere under AppData
   (see js/local-db-match.js). Dragging the folder onto the page is not
   subject to that, and webkitGetAsEntry() reads it lazily (one set folder
   at a time) instead of listing all ~170,000 files up front. The
   <input webkitdirectory> button is the fallback; it does list everything
   first, so it is slower on a big Songs folder. Either way the browser
   forgets the folder on reload, so it has to be dropped again.

   Queue: the collection's sets (js/osu.js getOsuCollection(), all modes)
   that are in the folder, or every song in it. Each set's first .osu names
   its audio file (AudioFilename). */
(function () {
    const LANGS = ['zh', 'zh-Hans', 'en', 'ja', 'ko', 'de', 'es', 'fr', 'ru', 'pl'];
    // [zh, zh-Hans, en, ja, ko, de, es, fr, ru] (pl is added below)
    const S = {
        title: ['背景音樂', '背景音乐', 'Background music', 'BGM', '배경 음악', 'Hintergrundmusik', 'Música de fondo', 'Musique de fond', 'Фоновая музыка'],
        intro: ['用你電腦裡 osu! 的歌，一首接一首播放收藏。檔案只在你的瀏覽器裡讀取，不會上傳。', '用你电脑里 osu! 的歌，一首接一首播放收藏。文件只在你的浏览器里读取，不会上传。',
            'Plays your collection one song after another from the osu! songs on your computer. The files are only read by your browser and never uploaded.',
            'パソコンにある osu! の曲で、コレクションを 1 曲ずつ続けて再生します。ファイルはブラウザーで読むだけで、アップロードされません。',
            '컴퓨터에 있는 osu! 곡으로 컬렉션을 한 곡씩 이어서 재생해요. 파일은 브라우저에서만 읽고 업로드되지 않아요.',
            'Spielt deine Sammlung Lied für Lied mit den osu!-Songs auf deinem Computer ab. Die Dateien liest nur dein Browser, nichts wird hochgeladen.',
            'Reproduce tu colección canción tras canción con los temas de osu! de tu ordenador. Solo tu navegador lee los archivos; no se sube nada.',
            "Joue ta collection morceau après morceau avec les chansons osu! de ton ordinateur. Seul ton navigateur lit les fichiers, rien n'est envoyé.",
            'Играет вашу коллекцию песня за песней из песен osu! на вашем компьютере. Файлы читает только браузер, ничего не загружается.'],
        drop: ['把 osu! 的 Songs 資料夾拖到這裡', '把 osu! 的 Songs 文件夹拖到这里', 'Drag your osu! Songs folder here', 'osu! の Songs フォルダーをここにドラッグ', 'osu! Songs 폴더를 여기로 끌어 놓기',
            'osu!-Ordner „Songs“ hierher ziehen', 'Arrastra aquí tu carpeta Songs de osu!', 'Glisse ici ton dossier Songs d’osu!', 'Перетащите сюда папку Songs из osu!'],
        pick: ['或選擇資料夾…', '或选择文件夹…', 'or choose the folder…', 'またはフォルダーを選ぶ…', '또는 폴더 선택…', 'oder Ordner wählen…', 'o elige la carpeta…', 'ou choisis le dossier…', 'или выберите папку…'],
        where: ['找不到？在 osu! 設定裡按「開啟 osu! 資料夾」，裡面的 Songs 就是。', '找不到？在 osu! 设置里按「打开 osu! 文件夹」，里面的 Songs 就是。',
            'Can’t find it? In osu!’s settings, click “Open osu! folder”: Songs is inside.', '見つからない？osu! の設定で「osu! フォルダーを開く」を押すと、中に Songs があります。',
            '못 찾겠다면 osu! 설정에서 "osu! 폴더 열기"를 누르세요. 그 안에 Songs가 있어요.', 'Nicht gefunden? In den osu!-Einstellungen „osu!-Ordner öffnen“ klicken: Darin liegt Songs.',
            '¿No la encuentras? En los ajustes de osu!, pulsa «Abrir carpeta de osu!»: dentro está Songs.', 'Introuvable ? Dans les options d’osu!, clique sur « Ouvrir le dossier osu! » : Songs est dedans.',
            'Не нашли? В настройках osu! нажмите «Открыть папку osu!»: Songs внутри.'],
        again: ['重新整理網頁後，瀏覽器會忘記資料夾，要再拖一次。', '刷新网页后，浏览器会忘记文件夹，要再拖一次。', 'After a reload the browser forgets the folder: drag it in again.',
            '再読み込みするとブラウザーはフォルダーを忘れるので、もう一度ドラッグしてください。', '새로고침하면 브라우저가 폴더를 잊어서 다시 끌어 놓아야 해요.', 'Nach dem Neuladen vergisst der Browser den Ordner: einfach erneut hineinziehen.',
            'Al recargar, el navegador olvida la carpeta: vuelve a arrastrarla.', 'Après un rechargement, le navigateur oublie le dossier : glisse-le à nouveau.', 'После перезагрузки браузер забывает папку: перетащите её снова.'],
        loading: ['讀取資料夾中…', '读取文件夹中…', 'Reading the folder…', 'フォルダーを読み込み中…', '폴더 읽는 중…', 'Ordner wird gelesen…', 'Leyendo la carpeta…', 'Lecture du dossier…', 'Читаю папку…'],
        empty: ['這個資料夾裡沒有 osu! 的歌。', '这个文件夹里没有 osu! 的歌。', 'No osu! songs in this folder.', 'このフォルダーに osu! の曲がありません。', '이 폴더에 osu! 곡이 없어요.',
            'In diesem Ordner sind keine osu!-Songs.', 'No hay canciones de osu! en esta carpeta.', 'Aucune chanson osu! dans ce dossier.', 'В этой папке нет песен osu!.'],
        src_col: ['收藏', '收藏', 'Collection', 'コレクション', '컬렉션', 'Sammlung', 'Colección', 'Collection', 'Коллекция'],
        src_all: ['全部歌曲', '全部歌曲', 'All songs', 'すべての曲', '모든 곡', 'Alle Songs', 'Todas', 'Toutes', 'Все песни'],
        count: ['{n} 首', '{n} 首', '{n} songs', '{n} 曲', '{n}곡', '{n} Songs', '{n} canciones', '{n} morceaux', 'Песен: {n}'],
        nomatch: ['收藏裡的歌都不在這個資料夾，改播全部歌曲。', '收藏里的歌都不在这个文件夹，改播全部歌曲。', 'None of your collection is in this folder, so all songs play instead.',
            'コレクションの曲がこのフォルダーにないので、すべての曲を再生します。', '컬렉션 곡이 이 폴더에 없어서 모든 곡을 재생해요.', 'Nichts aus deiner Sammlung ist in diesem Ordner, daher laufen alle Songs.',
            'Nada de tu colección está en esta carpeta, así que suenan todas.', 'Rien de ta collection n’est dans ce dossier : toutes les chansons sont jouées.', 'Из коллекции здесь ничего нет, поэтому играют все песни.'],
        shuffle: ['隨機播放', '随机播放', 'Shuffle', 'シャッフル', '셔플', 'Zufällig', 'Aleatorio', 'Aléatoire', 'Перемешать'],
        prev: ['上一首', '上一首', 'Previous', '前の曲', '이전 곡', 'Zurück', 'Anterior', 'Précédent', 'Предыдущая'],
        next: ['下一首', '下一首', 'Next', '次の曲', '다음 곡', 'Weiter', 'Siguiente', 'Suivant', 'Следующая'],
        play: ['播放', '播放', 'Play', '再生', '재생', 'Abspielen', 'Reproducir', 'Lire', 'Играть'],
        pause: ['暫停', '暂停', 'Pause', '一時停止', '일시 정지', 'Pause', 'Pausa', 'Pause', 'Пауза'],
        volume: ['音量', '音量', 'Volume', '音量', '볼륨', 'Lautstärke', 'Volumen', 'Volume', 'Громкость'],
        close: ['收起', '收起', 'Hide', 'たたむ', '접기', 'Einklappen', 'Ocultar', 'Réduire', 'Свернуть'],
        unlink: ['換資料夾', '换文件夹', 'Change folder', 'フォルダーを変更', '폴더 바꾸기', 'Ordner wechseln', 'Cambiar carpeta', 'Changer de dossier', 'Сменить папку'],
        yield: ['其他聲音播放中，結束後背景音樂會自動繼續', '其他声音播放中，结束后背景音乐会自动继续', 'Another sound is playing: the music comes back when it ends', '他の音が再生中です。終わると BGM が自動で戻ります',
            '다른 소리가 재생 중이에요. 끝나면 배경 음악이 자동으로 이어져요', 'Gerade läuft etwas anderes: Danach geht die Musik von selbst weiter', 'Suena otra cosa: la música vuelve sola cuando termine',
            'Un autre son est en cours : la musique reprend toute seule ensuite', 'Играет другой звук: музыка продолжится сама, когда он закончится'],
        resume: ['繼續使用上次的資料夾', '继续使用上次的文件夹', 'Use the folder from last time', '前回のフォルダーを使う', '지난번 폴더 사용', 'Ordner vom letzten Mal verwenden', 'Usar la carpeta de la última vez',
            'Reprendre le dossier de la dernière fois', 'Использовать папку с прошлого раза'],
        resume_note: ['Chrome 會先問一次是否允許網站讀取這個資料夾。', 'Chrome 会先问一次是否允许网站读取这个文件夹。', 'Chrome asks once whether the site may read this folder.', 'Chrome がこのフォルダーを読んでよいか一度確認します。',
            'Chrome이 이 폴더를 읽어도 되는지 한 번 물어봐요.', 'Chrome fragt einmal, ob die Website diesen Ordner lesen darf.', 'Chrome pregunta una vez si el sitio puede leer esta carpeta.',
            'Chrome demande une fois si le site peut lire ce dossier.', 'Chrome один раз спросит, можно ли сайту читать эту папку.'],
        d_missing: ['在這台電腦的常見位置找不到 osu!。請選擇你的 osu! 資料夾（有 osu!.exe 的那個）。', '在这台电脑的常见位置找不到 osu!。请选择你的 osu! 文件夹（有 osu!.exe 的那个）。',
            'osu! wasn’t found in the usual places on this computer. Choose your osu! folder (the one with osu!.exe).', 'このパソコンのいつもの場所に osu! が見つかりません。osu! フォルダー（osu!.exe があるところ）を選んでください。',
            '이 컴퓨터의 일반적인 위치에서 osu!를 찾지 못했어요. osu! 폴더(osu!.exe가 있는 곳)를 선택하세요.', 'osu! wurde an den üblichen Orten nicht gefunden. Wähle deinen osu!-Ordner (den mit osu!.exe).',
            'No se encontró osu! en los lugares habituales. Elige tu carpeta de osu! (la que tiene osu!.exe).', 'osu! est introuvable aux emplacements habituels. Choisis ton dossier osu! (celui avec osu!.exe).',
            'osu! не найдена в обычных местах. Выберите папку osu! (ту, где osu!.exe).'],
        d_pick: ['選擇 osu! 資料夾…', '选择 osu! 文件夹…', 'Choose the osu! folder…', 'osu! フォルダーを選ぶ…', 'osu! 폴더 선택…', 'osu!-Ordner wählen…', 'Elegir la carpeta de osu!…', 'Choisir le dossier osu!…', 'Выбрать папку osu!…'],
        release: ['放開來播放', '松开来播放', 'Drop to play', '離すと再生', '놓으면 재생', 'Loslassen zum Abspielen', 'Suelta para reproducir', 'Lâche pour jouer', 'Отпустите, чтобы играть'],
    };
    const PL = {
        "title": "Muzyka w tle",
        "intro": "Odtwarza twoją kolekcję utwór po utworze z piosenek osu! na twoim komputerze. Pliki czyta tylko twoja przeglądarka, nic nie jest wysyłane.",
        "drop": "Przeciągnij tu folder Songs z osu!",
        "pick": "albo wybierz folder…",
        "where": "Nie możesz go znaleźć? W ustawieniach osu! kliknij „Otwórz folder osu!”: Songs jest w środku.",
        "again": "Po przeładowaniu przeglądarka zapomina folder: przeciągnij go ponownie.",
        "loading": "Czytanie folderu…",
        "empty": "W tym folderze nie ma utworów osu!.",
        "src_col": "Kolekcja",
        "src_all": "Wszystkie utwory",
        "count": "Utwory: {n}",
        "nomatch": "Żadnego utworu z kolekcji nie ma w tym folderze, więc grają wszystkie utwory.",
        "shuffle": "Losowo",
        "prev": "Poprzedni",
        "next": "Następny",
        "play": "Odtwórz",
        "pause": "Pauza",
        "volume": "Głośność",
        "close": "Ukryj",
        "unlink": "Zmień folder",
        "yield": "Gra inny dźwięk: muzyka wróci, gdy się skończy",
        "resume": "Użyj folderu z ostatniego razu",
        "resume_note": "Chrome raz zapyta, czy strona może czytać ten folder.",
        "d_missing": "Nie znaleziono osu! w zwykłych miejscach na tym komputerze. Wybierz folder osu! (ten z osu!.exe).",
        "d_pick": "Wybierz folder osu!…",
        "release": "Puść, aby odtworzyć"
    };
    for (const k in PL) if (S[k]) S[k][9] = PL[k];
    const L = (k, p) => {
        const row = S[k]; const i = LANGS.indexOf(typeof siteLang === 'string' ? siteLang : 'zh');
        let s = row ? row[i < 0 ? 0 : i] || row[0] : k;
        if (p) for (const [a, b] of Object.entries(p)) s = s.split(`{${a}}`).join(b);
        return s;
    };
    const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    const PREF = 'bgm_prefs_v1';
    let prefs = { vol: 0.5, shuffle: true, src: 'col' };
    try { prefs = { ...prefs, ...(JSON.parse(localStorage.getItem(PREF)) || {}) }; } catch { /* defaults */ }
    const savePrefs = () => { try { localStorage.setItem(PREF, JSON.stringify(prefs)); } catch { /* full */ } };

    // ---------- the folder ----------
    // a set: { id (beatmapset id or null), name (folder name), list(): [{ name, getFile() }] }
    let lib = null; // { sets: Map<id, set>, other: [set] }
    const readDir = (dir) => new Promise((res, rej) => {
        const r = dir.createReader(); const out = [];
        const step = () => r.readEntries((es) => { if (!es.length) return res(out); out.push(...es); step(); }, rej);
        step();
    });
    const entryFile = (fe) => new Promise((res, rej) => fe.file(res, rej));
    const setOf = (name, list) => { const m = /^(\d+)\s/.exec(name); return { id: m ? Number(m[1]) : null, name, list }; };
    function makeLib(sets) {
        const out = { sets: new Map(), other: [] };
        for (const s of sets) { if (s.id && !out.sets.has(s.id)) out.sets.set(s.id, s); else out.other.push(s); }
        return out;
    }
    async function libFromEntry(dir) {
        let kids = await readDir(dir);
        // the osu! folder itself: go into its Songs
        const songs = kids.find((e) => e.isDirectory && /^songs$/i.test(e.name));
        if (songs && !kids.some((e) => e.isFile && /\.osu$/i.test(e.name))) kids = await readDir(songs);
        // one set folder dropped on its own
        if (kids.some((e) => e.isFile && /\.osu$/i.test(e.name))) kids = [dir];
        const fileList = (d) => async () => (await readDir(d)).filter((e) => e.isFile).map((e) => ({ name: e.name, getFile: () => entryFile(e) }));
        return makeLib(kids.filter((e) => e.isDirectory).map((d) => setOf(d.name, fileList(d))));
    }
    // A dropped folder can also come as a FileSystemDirectoryHandle (Chrome, Edge), and a handle can be kept in
    // IndexedDB: on the next visit one click (and Chrome's "allow?" once, or never with "allow on every visit")
    // opens the same folder again. The entry above is the fallback when the browser gives no handle.
    async function libFromHandle(dir) {
        const kids = async (d) => { const out = []; for await (const h of d.values()) out.push(h); return out; };
        const isOsu = (h) => h.kind === 'file' && /\.osu$/i.test(h.name);
        let k = await kids(dir);
        const songs = k.find((h) => h.kind === 'directory' && /^songs$/i.test(h.name));
        if (songs && !k.some(isOsu)) k = await kids(songs);
        if (k.some(isOsu)) k = [dir];
        const fileList = (d) => async () => (await kids(d)).filter((h) => h.kind === 'file').map((h) => ({ name: h.name, getFile: () => h.getFile() }));
        return makeLib(k.filter((h) => h.kind === 'directory').map((d) => setOf(d.name, fileList(d))));
    }
    const idb = (mode, fn) => new Promise((res, rej) => {
        if (!window.indexedDB) return rej(new Error('no idb'));
        const o = indexedDB.open('bgm-v1', 1);
        o.onupgradeneeded = () => o.result.createObjectStore('kv');
        o.onerror = () => rej(o.error);
        o.onsuccess = () => { const t = o.result.transaction('kv', mode), r = fn(t.objectStore('kv')); t.oncomplete = () => { o.result.close(); res(r.result); }; t.onerror = () => rej(t.error); };
    });
    const keepHandle = (h) => idb('readwrite', (st) => st.put(h, 'songs')).catch(() => {});
    const keptHandle = () => idb('readonly', (st) => st.get('songs')).catch(() => null);
    const forgetHandle = () => idb('readwrite', (st) => st.delete('songs')).catch(() => {});
    // In the desktop app (desktop/), window.osuDesktop reads the osu! folder itself: no dragging, nothing to remember.
    const D = window.osuDesktop || null;
    let dMissing = false;
    async function libFromDesktop() {
        const sets = await D.sets();
        return makeLib(sets.map((name) => setOf(name, async () => (await D.files(name)).map((f) => ({
            name: f, getFile: async () => new File([await (await fetch(D.fileUrl(name, f))).blob()], f),
        })))));
    }
    async function fromDesktop(play) {
        let i = null; try { i = await D.info(); } catch { i = null; }
        dMissing = !(i && i.found);
        if (dMissing) { draw(); return; }
        if (await link(libFromDesktop, play)) remembered = true;
    }
    let saved = null, remembered = false; // a folder from an earlier visit, waiting for a click; whether this one will be kept
    function libFromFiles(files) {
        // group the files lying directly in a folder that has .osu files
        const groups = new Map();
        for (const f of files) {
            const p = (f.webkitRelativePath || f.name).split('/'); if (p.length < 2) continue;
            const key = p.slice(0, -1).join('/');
            let g = groups.get(key); if (!g) groups.set(key, (g = { name: p[p.length - 2], files: [], osu: false }));
            g.files.push(f); if (/\.osu$/i.test(f.name)) g.osu = true;
        }
        const sets = [];
        for (const g of groups.values()) if (g.osu) { const items = g.files.map((f) => ({ name: f.name, getFile: async () => f })); sets.push(setOf(g.name, async () => items)); }
        return makeLib(sets);
    }
    // the audio file a set's .osu names, with the song's title / artist
    async function resolve(set) {
        const files = await set.list();
        for (const o of files.filter((f) => /\.osu$/i.test(f.name))) {
            const txt = await (await o.getFile()).text();
            const m = /^AudioFilename:\s*(.+?)\s*$/m.exec(txt); if (!m) continue;
            const a = files.find((f) => f.name.toLowerCase() === m[1].toLowerCase()); if (!a) continue;
            const meta = (k) => ((new RegExp(`^${k}:(.*)$`, 'm').exec(txt) || [])[1] || '').trim();
            return { file: await a.getFile(), title: meta('Title'), artist: meta('Artist') };
        }
        return null;
    }

    // ---------- the queue ----------
    let queue = [], order = [], pos = -1, history = [], fails = 0, fellBack = false;
    function buildQueue() {
        fellBack = false;
        const col = typeof getOsuCollection === 'function' ? getOsuCollection() : {};
        const seen = new Map();
        for (const [mode, arr] of Object.entries(col)) for (const s of arr || []) if (!seen.has(s.beatmapset_id)) seen.set(s.beatmapset_id, { id: s.beatmapset_id, title: s.title, artist: s.artist, mode });
        const all = () => [...lib.sets.values(), ...lib.other].map((s) => { const t = s.name.replace(/^\d+\s+/, ''); const k = t.indexOf(' - '); const c = s.id && seen.get(s.id); return { id: s.id, title: c ? c.title : k > 0 ? t.slice(k + 3) : t, artist: c ? c.artist : k > 0 ? t.slice(0, k) : '', set: s }; });
        if (prefs.src === 'col') {
            queue = [...seen.values()].filter((x) => lib.sets.has(x.id)).map((x) => ({ ...x, set: lib.sets.get(x.id) }));
            if (!queue.length) { queue = all(); fellBack = true; }
        } else queue = all();
        order = queue.map((_, i) => i);
        if (prefs.shuffle) for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
        pos = -1; history = [];
        colSig = sigNow();
    }
    // The collection can change under a playing queue (signing in brings the cloud copy a few seconds after the
    // page opens; the visitor adds maps): then the queue is built again, keeping the song that is playing.
    let colSig = '';
    function sigNow() {
        const col = typeof getOsuCollection === 'function' ? getOsuCollection() : {};
        let n = 0, sum = 0; for (const arr of Object.values(col)) for (const x of arr || []) { n++; sum = (sum + (Number(x.beatmapset_id) || 0)) % 1e9; }
        return `${n}:${sum}`;
    }
    setInterval(() => {
        if (!lib || prefs.src !== 'col' || document.hidden || sigNow() === colSig) return;
        const keep = cur; buildQueue();
        if (keep) { const i = order.findIndex((k) => queue[k].set === keep.set); pos = i >= 0 ? i : -1; }
        draw();
    }, 5000);

    // ---------- playback ----------
    const audio = new Audio(); audio.preload = 'auto';
    let cur = null, url = null, busy = false, userPaused = false, yielded = false;
    // once a click or a drop allows it, the sound goes through Web Audio: a gain to fade with, an analyser for the visuals
    let actx = null, gain = null, an = null, freq = null;
    function audioGraph() {
        if (actx) { if (actx.state === 'suspended') actx.resume().catch(() => {}); return; }
        if (!window.AudioContext) return;
        try {
            actx = new AudioContext();
            const src = actx.createMediaElementSource(audio);
            an = actx.createAnalyser(); an.fftSize = 512; an.smoothingTimeConstant = 0.8; freq = new Uint8Array(an.frequencyBinCount);
            gain = actx.createGain(); gain.gain.value = level(prefs.vol); audio.volume = 1; // the gain sets the volume from here on
            src.connect(an); an.connect(gain); gain.connect(actx.destination);
        } catch { actx = null; an = null; }
    }
    // While the opening intro (js/site-intro.js) is on screen its own sound is just starting, and a first AudioContext made
    // then waited about 1.6 s for the sound device and froze the page (the app plays at once, measured 2026-12-10; made
    // later it takes ~10 ms). So the music starts on the plain <audio> and goes through Web Audio once the intro is gone.
    let graphWait = 0;
    function graphSoon() {
        if (actx || !document.getElementById('site-intro')) return audioGraph();
        if (graphWait) return;
        graphWait = setInterval(() => {
            if (document.getElementById('site-intro')) return;
            clearInterval(graphWait); graphWait = 0;
            setTimeout(() => { if (!audio.paused || cur) audioGraph(); }, 300);
        }, 200);
    }
    /* The slider is how loud it sounds, not the raw level: hearing is logarithmic, so a straight slider sounded
       nearly full at its middle (owner 2026-12-11). Cubed, like most players: the middle is 1/8 of full (about
       -18 dB), the default. */
    const level = (v) => Math.max(0, Math.min(1, v)) ** 3;
    function ramp(v, ms) {
        v = level(v);
        if (!gain) { audio.volume = v; return; }
        const g = gain.gain, t = actx.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(v, t + ms / 1000);
    }
    audio.volume = level(prefs.vol);
    let fadeT = 0;
    function fadePause() { clearTimeout(fadeT); ramp(0, 450); fadeT = setTimeout(() => audio.pause(), 470); }
    function fadePlay() { clearTimeout(fadeT); graphSoon(); ramp(0, 0); origPlay.call(audio).then(() => ramp(prefs.vol, 900)).catch(() => {}); }

    // ---------- other sounds on the page: the music steps aside, then comes back ----------
    // song previews (new Audio, never in the page), the how-to video (<video> with its own controls), the replay
    // player (its whole overlay, versus included: it has paused moments too), and a YouTube video in a news post
    // (only that it was clicked into is known, not when it ends, so the music stays off after it)
    const origPlay = HTMLMediaElement.prototype.play;
    const others = new Set();
    function watchMedia(m) {
        if (m === audio || others.has(m)) return;
        others.add(m);
        for (const ev of ['playing', 'pause', 'ended', 'emptied', 'abort']) m.addEventListener(ev, checkOthers);
    }
    HTMLMediaElement.prototype.play = function (...a) { const p = origPlay.apply(this, a); if (this !== audio) { watchMedia(this); checkOthers(); } return p; };
    document.addEventListener('play', (e) => { if (e.target instanceof HTMLMediaElement && e.target !== audio) { watchMedia(e.target); checkOthers(); } }, true);
    const replayOpen = () => { const r = document.querySelector('.rp-overlay'); return !!(r && !r.hidden); };
    let ytOn = false;
    window.addEventListener('blur', () => setTimeout(() => { const f = document.activeElement; if (f && f.tagName === 'IFRAME' && /youtube/i.test(f.src || '')) { ytOn = true; checkOthers(); } }, 0));
    const otherOn = () => replayOpen() || ytOn || [...others].some((m) => !m.paused && !m.ended);
    let resumeT = 0;
    function checkOthers() {
        clearTimeout(resumeT);
        if (otherOn()) {
            if (cur && !audio.paused) { yielded = true; fadePause(); if (open) setOpen(false); }
            draw(); return;
        }
        // a moment after the other sound stops (clicking from one preview to the next shouldn't bring it back in between)
        if (yielded) resumeT = setTimeout(() => { if (!otherOn() && yielded && !userPaused) { yielded = false; fadePlay(); } }, 900);
    }
    new MutationObserver((recs) => { if (recs.some((r) => r.target.classList && r.target.classList.contains('rp-overlay'))) checkOthers(); })
        .observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['hidden'] });

    async function playAt(p, push = true) {
        if (!queue.length || busy) return;
        busy = true; userPaused = false; graphSoon();
        try {
            for (let tries = 0; tries < 8; tries++) {
                pos = ((p % order.length) + order.length) % order.length;
                const q = queue[order[pos]];
                let r = null; try { r = await resolve(q.set); } catch { r = null; }
                if (!r) { p = pos + 1; continue; }
                if (push && cur) history.push(cur.qi);
                if (url) URL.revokeObjectURL(url);
                url = URL.createObjectURL(r.file);
                cur = { ...q, qi: pos, title: q.title || r.title, artist: q.artist || r.artist };
                audio.src = url;
                if (otherOn()) { yielded = true; draw(); media(); return; } // something else is playing: wait for it
                ramp(prefs.vol, 0);
                try { await origPlay.call(audio); fails = 0; } catch { /* autoplay blocked: shows paused */ }
                draw(); media();
                return;
            }
        } finally { busy = false; }
    }
    const next = () => playAt(pos + 1);
    function prev() {
        if (audio.currentTime > 3 || !history.length) { audio.currentTime = 0; return; }
        playAt(history.pop(), false);
    }
    function toggle() {
        if (!cur) return next();
        if (audio.paused) {
            // played by hand: the other sounds stop for it (the replay keeps its own controls)
            userPaused = false; yielded = false; ytOn = false;
            for (const m of others) if (!m.paused) m.pause();
            audioGraph(); ramp(prefs.vol, 0); origPlay.call(audio).catch(() => {});
        } else { userPaused = true; yielded = false; audio.pause(); }
    }
    audio.addEventListener('ended', next);
    audio.addEventListener('error', () => { if (cur && ++fails < 5) next(); });
    audio.addEventListener('play', () => { draw(); loop(); }); audio.addEventListener('pause', () => draw());
    audio.addEventListener('timeupdate', progress);
    function progress() {
        if (!pop || !open) return; const d = audio.duration || 0;
        const bar = pop.querySelector('.bgm-bar i'); if (bar) bar.style.width = d ? `${(audio.currentTime / d) * 100}%` : '0';
        const a = pop.querySelector('.bgm-t0'), b = pop.querySelector('.bgm-t1'); if (a) a.textContent = fmt(audio.currentTime); if (b) b.textContent = fmt(d);
    }
    const fmt = (s) => (isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00');
    // the square cover at 2x (shown round, on the record)
    const cover = (id) => (id ? `https://assets.ppy.sh/beatmaps/${id}/covers/list@2x.jpg` : '');
    function media() {
        if (!('mediaSession' in navigator) || !cur) return;
        navigator.mediaSession.metadata = new MediaMetadata({ title: cur.title, artist: cur.artist, artwork: cur.id ? [{ src: cover(cur.id), sizes: '300x300', type: 'image/jpeg' }] : [] });
        navigator.mediaSession.setActionHandler('play', toggle); navigator.mediaSession.setActionHandler('pause', toggle);
        navigator.mediaSession.setActionHandler('nexttrack', next); navigator.mediaSession.setActionHandler('previoustrack', prev);
    }

    // ---------- the visuals ----------
    let raf = 0;
    function loop() {
        if (raf) return;
        const tick = () => {
            raf = 0;
            if (audio.paused || !an) { idleViz(); return; }
            an.getByteFrequencyData(freq);
            const band = (a, b) => { let s = 0; for (let i = a; i < b; i++) s += freq[i]; return s / (b - a) / 255; };
            const bass = band(1, 6), mid = band(6, 40), hi = band(40, 120);
            // the header button's four bars
            if (btn) { const e = btn.style; e.setProperty('--e0', bass.toFixed(3)); e.setProperty('--e1', mid.toFixed(3)); e.setProperty('--e2', band(20, 60).toFixed(3)); e.setProperty('--e3', hi.toFixed(3)); }
            if (open && pop) {
                const cv = pop.querySelector('canvas.bgm-viz'); if (cv) drawViz(cv);
            }
            raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
    }
    function idleViz() { if (btn) for (let i = 0; i < 4; i++) btn.style.setProperty('--e' + i, '0'); }
    function fit(cv) {
        const r = cv.getBoundingClientRect(), d = window.devicePixelRatio || 1, w = Math.round(r.width * d), h = Math.round(r.height * d);
        if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
        const x = cv.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, w, h); return [x, w, h, d];
    }
    const PINK = [244, 114, 182];
    function drawViz(cv) {
        const [x, w, h, d] = fit(cv); if (!w || !h) return;
        // a row of bars, low notes on the left
        const n = 40, gap = 2 * d, bw = (w - gap * (n - 1)) / n;
        const grad = x.createLinearGradient(0, h, 0, 0); grad.addColorStop(0, `rgba(${PINK.join(',')},.95)`); grad.addColorStop(1, 'rgba(255,255,255,.9)');
        x.fillStyle = grad;
        for (let i = 0; i < n; i++) {
            const k = i / n;
            const v = freq[2 + Math.floor(k * 90)] / 255, bh = Math.max(2 * d, v * v * h);
            x.beginPath(); x.roundRect ? x.roundRect(i * (bw + gap), h - bh, bw, bh, Math.min(bw / 2, 2 * d)) : x.rect(i * (bw + gap), h - bh, bw, bh); x.fill();
        }
    }

    // ---------- the header button and its panel ----------
    const IC = {
        note: '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M9 17.5a3 3 0 1 1-2-2.83V5l12-2v11.5a3 3 0 1 1-2-2.83V7.35l-8 1.33z"/></svg>',
        play: '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M8 5.5v13l10.5-6.5z"/></svg>',
        pause: '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M7 5h3.5v14H7zm6.5 0H17v14h-3.5z"/></svg>',
        prev: '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M6 5h2v14H6zm3 7 10-7v14z"/></svg>',
        next: '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M16 5h2v14h-2zM5 5l10 7-10 7z"/></svg>',
        shuffle: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/></svg>',
        vol: '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M4 9h4l5-4v14l-5-4H4zm12.5 3a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4z"/></svg>',
        folder: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H10l2 2.5h7.5A1.5 1.5 0 0 1 21 9v9.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z"/></svg>',
        drop: '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7.5A1.5 1.5 0 0 1 4.5 6H10l2 2.5h7.5A1.5 1.5 0 0 1 21 10v8.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z"/><path d="M12 11v6m-2.5-2.5L12 17l2.5-2.5"/></svg>',
    };
    let btn = null, pop = null, overlay = null, picker = null, open = false, msg = '';
    function mount() {
        if (btn || !document.body) return;
        const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
        btn = document.createElement('button'); btn.type = 'button'; btn.className = 'bgm-btn header-ctl'; btn.setAttribute('aria-haspopup', 'true'); btn.setAttribute('aria-expanded', 'false');
        btn.innerHTML = `<span class="bgm-ico">${IC.note}</span><span class="bgm-eq" aria-hidden="true"><i></i><i></i><i></i><i></i></span>`;
        const slot = document.getElementById('bgm-slot'); (slot || document.body).appendChild(btn);
        if (!slot) btn.classList.add('bgm-float');
        btn.addEventListener('click', (e) => { e.stopPropagation(); setOpen(!open); });
        pop = document.createElement('div'); pop.className = 'bgm-pop'; pop.hidden = true; pop.setAttribute('role', 'dialog');
        document.body.appendChild(pop);
        // (stopped here: the panel redraws on a click, so by the time the page sees it the clicked button is gone and it would look like a click outside)
        pop.addEventListener('click', (e) => { e.stopPropagation(); onClick(e); });
        pop.addEventListener('input', (e) => { if (e.target.matches('.bgm-vol')) { prefs.vol = Number(e.target.value); ramp(prefs.vol, 0); savePrefs(); } });
        pop.addEventListener('pointerdown', (e) => { const b = e.target.closest('.bgm-bar'); if (b && audio.duration) { const r = b.getBoundingClientRect(); audio.currentTime = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * audio.duration; } });
        overlay = document.createElement('div'); overlay.className = 'bgm-drop'; overlay.hidden = true; document.body.appendChild(overlay);
        picker = document.createElement('input'); picker.type = 'file'; picker.webkitdirectory = true; picker.hidden = true; document.body.appendChild(picker);
        picker.addEventListener('change', async (e) => { const f = [...(e.target.files || [])]; e.target.value = ''; if (f.length) await link(() => libFromFiles(f)); });
        document.addEventListener('click', (e) => { if (open && !pop.contains(e.target) && e.target !== btn) setOpen(false); });
        document.addEventListener('keydown', (e) => { if (open && e.key === 'Escape') setOpen(false); });
        window.addEventListener('resize', place);
        // a folder dropped anywhere on the page while the panel is open
        let depth = 0;
        const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
        document.addEventListener('dragenter', (e) => { if (!open || !hasFiles(e)) return; depth++; overlay.hidden = false; });
        document.addEventListener('dragleave', () => { if (depth && --depth === 0) overlay.hidden = true; });
        document.addEventListener('dragover', (e) => { if (open && hasFiles(e) && !e.defaultPrevented) e.preventDefault(); });
        document.addEventListener('drop', async (e) => {
            depth = 0; overlay.hidden = true;
            // a drop another part of the page took (a replay file on the replay hub) is theirs
            if (!open || !hasFiles(e) || e.defaultPrevented) return;
            // only a folder is ours (a dropped .osr file goes on to the replay player's own handler)
            // (both asked for now: the drop's data is gone after this event)
            const items = [...e.dataTransfer.items].filter((i) => i.kind === 'file');
            const ents = items.map((i) => i.webkitGetAsEntry && i.webkitGetAsEntry());
            const k = ents.findIndex((x) => x && x.isDirectory); if (k < 0) return;
            // (Chrome refuses the handle for a folder under AppData, osu!stable's default, with an AbortError, as its picker does: checked 2026-12-05)
            const hp = items[k].getAsFileSystemHandle ? items[k].getAsFileSystemHandle().catch(() => null) : Promise.resolve(null);
            e.preventDefault();
            const h = await hp;
            if (h && h.kind === 'directory' && (await link(() => libFromHandle(h)))) { remembered = true; saved = null; keepHandle(h); draw(); return; }
            remembered = false; await link(() => libFromEntry(ents[k]));
        });
        draw();
    }
    function setOpen(v) { open = v; btn.setAttribute('aria-expanded', String(v)); draw(); place(); if (v) loop(); }
    function place() {
        if (!open || !btn || !pop) return;
        const r = btn.getBoundingClientRect(), w = pop.offsetWidth;
        pop.style.top = `${Math.round(r.bottom + 10)}px`;
        pop.style.left = `${Math.round(Math.max(8, Math.min(innerWidth - w - 8, r.right - w)))}px`;
        pop.style.setProperty('--tip', `${Math.round(Math.min(w - 18, Math.max(18, r.left + r.width / 2 - parseFloat(pop.style.left))))}px`);
    }
    async function link(make, play = true) {
        msg = L('loading'); draw();
        try { lib = await make(); } catch { lib = null; }
        if (!lib || !(lib.sets.size + lib.other.length)) { lib = null; msg = L('empty'); draw(); return false; }
        msg = ''; buildQueue(); draw(); if (play) resumeOrNext();
        return true;
    }
    // The page reloads (a new site version, the app's 立即更新): the song that was playing goes on from where it
    // was, not the next one. Kept per tab (sessionStorage), read once, only if fresh.
    const RESUME = 'bgm_resume_v1';
    function keepPlace() {
        if (!cur || !cur.set) return;
        try { sessionStorage.setItem(RESUME, JSON.stringify({ name: cur.set.name, t: audio.currentTime || 0, paused: audio.paused, at: Date.now() })); } catch { /* ignore */ }
    }
    setInterval(() => { if (cur && !audio.paused) keepPlace(); }, 3000);
    addEventListener('pagehide', keepPlace);
    function resumeOrNext() {
        let r = null;
        try { r = JSON.parse(sessionStorage.getItem(RESUME)); sessionStorage.removeItem(RESUME); } catch { r = null; }
        const i = r && Date.now() - r.at < 30 * 60000 ? order.findIndex((k) => queue[k].set.name === r.name) : -1;
        if (i < 0) return next();
        if (r.paused) { pos = i - 1; draw(); return; } // it was paused: the play button starts that song
        const seek = () => { try { if (r.t > 1 && r.t < (audio.duration || Infinity) - 2) audio.currentTime = r.t; } catch { /* ignore */ } };
        audio.addEventListener('loadedmetadata', seek, { once: true });
        playAt(i);
    }
    async function resume() {
        const h = saved; if (!h) return;
        let ok = false; try { ok = (await h.requestPermission({ mode: 'read' })) === 'granted'; } catch { ok = false; }
        if (!ok) return;
        if (await link(() => libFromHandle(h))) { remembered = true; saved = null; }
    }
    // the folder from last time: ready at once if Chrome already allows it (no sound until a click, as browsers require)
    async function restore() {
        const h = await keptHandle(); if (!h || !h.queryPermission) return;
        let st = 'prompt'; try { st = await h.queryPermission({ mode: 'read' }); } catch { return; }
        if (st === 'granted' && (await link(() => libFromHandle(h), false))) { remembered = true; return; }
        saved = h; draw();
    }
    function onClick(e) {
        const b = e.target.closest('[data-a]'); if (!b) return;
        const a = b.dataset.a;
        if (a === 'pick') picker.click();
        else if (a === 'resume') resume();
        else if (a === 'dpick') D.pick().then(() => fromDesktop(true), () => {});
        else if (a === 'toggle') toggle();
        else if (a === 'next') next();
        else if (a === 'prev') prev();
        else if (a === 'shuffle') { prefs.shuffle = !prefs.shuffle; savePrefs(); const keep = cur; buildQueue(); if (keep) pos = Math.max(0, order.findIndex((i) => queue[i].set === keep.set)); draw(); }
        else if (a === 'src') { prefs.src = b.dataset.v; savePrefs(); if (lib) { buildQueue(); next(); } draw(); }
        else if (a === 'unlink' && D) { D.pick().then((i) => { if (i && i.found) { audio.pause(); cur = null; fromDesktop(true); } }, () => {}); }
        else if (a === 'unlink') { audio.pause(); lib = null; cur = null; queue = []; saved = null; remembered = false; forgetHandle(); draw(); }
    }
    const btnTitle = () => (yielded && cur ? L('yield') : cur ? `${L('title')}: ${cur.title}` : L('title'));
    function draw() {
        if (!btn) return;
        const playing = cur && !audio.paused;
        btn.classList.toggle('playing', !!playing); btn.classList.toggle('waiting', !!(yielded && cur && !playing));
        btn.title = btnTitle(); btn.setAttribute('aria-label', btnTitle());
        pop.hidden = !open; pop.setAttribute('aria-label', L('title'));
        pop.classList.toggle('playing', !!playing);
        if (!open) return;
        if (!lib && D) {
            pop.innerHTML = `<div class="bgm-empty">
                <div class="bgm-eh">${IC.note}<b>${esc(L('title'))}</b></div>
                ${msg ? `<p class="bgm-msg">${esc(msg)}</p>` : ''}
                ${dMissing ? `<p>${esc(L('d_missing'))}</p><button type="button" class="bgm-resume" data-a="dpick">${IC.folder}<span><b>${esc(L('d_pick'))}</b></span></button>` : ''}</div>`;
            place(); return;
        }
        if (!lib) {
            pop.innerHTML = `<div class="bgm-empty">
                <div class="bgm-eh">${IC.note}<b>${esc(L('title'))}</b></div>
                <p>${esc(L('intro'))}</p>
                ${saved ? `<button type="button" class="bgm-resume" data-a="resume">${IC.folder}<span><b>${esc(L('resume'))}</b><small>${saved.name ? `${esc(saved.name)} · ` : ''}${esc(L('resume_note'))}</small></span></button>` : ''}
                <div class="bgm-zone">${IC.drop}<b>${esc(L('drop'))}</b><button type="button" data-a="pick">${esc(L('pick'))}</button></div>
                ${msg ? `<p class="bgm-msg">${esc(msg)}</p>` : ''}<p class="bgm-hint">${esc(L('where'))}</p></div>`;
            place(); return;
        }
        const c = cur || {};
        const art = (cls) => `<div class="${cls}">${c.id ? `<img src="${esc(cover(c.id))}" alt="" onerror="this.remove()">` : ''}${IC.note}</div>`;
        const titles = (cls = '') => `<div class="bgm-titles ${cls}"><b title="${esc(c.title)}">${esc(c.title || '—')}</b><span title="${esc(c.artist)}">${esc(c.artist || '')}</span></div>`;
        // the cover is the label of a record that turns while it plays; the arm lowers onto it
        const top = `<div class="bgm-deck"><div class="bgm-disc">${art('bgm-label')}</div><div class="bgm-arm"></div><div class="bgm-side">${titles()}<canvas class="bgm-viz"></canvas></div></div>`;
        pop.innerHTML = `${top}
            <div class="bgm-prog"><span class="bgm-t0">0:00</span><div class="bgm-bar"><i></i></div><span class="bgm-t1">0:00</span></div>
            <div class="bgm-ctl">
                <button type="button" data-a="shuffle" class="sm ${prefs.shuffle ? 'on' : ''}" title="${esc(L('shuffle'))}" aria-label="${esc(L('shuffle'))}" aria-pressed="${prefs.shuffle}">${IC.shuffle}</button>
                <button type="button" data-a="prev" title="${esc(L('prev'))}" aria-label="${esc(L('prev'))}">${IC.prev}</button>
                <button type="button" data-a="toggle" class="big" title="${esc(L(playing ? 'pause' : 'play'))}" aria-label="${esc(L(playing ? 'pause' : 'play'))}">${playing ? IC.pause : IC.play}</button>
                <button type="button" data-a="next" title="${esc(L('next'))}" aria-label="${esc(L('next'))}">${IC.next}</button>
                <label class="bgm-v" title="${esc(L('volume'))}">${IC.vol}<input class="bgm-vol" type="range" min="0" max="1" step="0.01" value="${prefs.vol}" aria-label="${esc(L('volume'))}"></label>
            </div>
            <div class="bgm-foot">
                <span class="bgm-src" role="group">${['col', 'all'].map((v) => `<button type="button" data-a="src" data-v="${v}" aria-pressed="${prefs.src === v}">${esc(L(v === 'col' ? 'src_col' : 'src_all'))}</button>`).join('')}</span>
                <span class="bgm-n">${esc(L('count', { n: queue.length.toLocaleString() }))}</span>
                <button type="button" class="bgm-link" data-a="unlink" title="${esc(L('unlink'))}">${IC.folder}<span>${esc(L('unlink'))}</span></button>
            </div>
            ${fellBack ? `<p class="bgm-msg">${esc(L('nomatch'))}</p>` : ''}${remembered ? '' : `<p class="bgm-note">${esc(L('again'))}</p>`}${yielded && cur && !playing ? `<p class="bgm-msg">${esc(L('yield'))}</p>` : ''}`;
        progress(); place();
    }

    const CSS = `
    /* the header button: a note, or four bars dancing to the music */
    .bgm-slot { display: contents; }
    /* the same round chip as the search button next to it */
    .bgm-btn { position: relative; display: inline-grid; place-items: center; width: 36px; height: 36px; padding: 0; border-radius: 50%; cursor: pointer;
        background: var(--lang-pill-bg); border: var(--line, 1px) solid var(--lang-pill-border); color: var(--lang-pill-text); font-size: var(--fs-16, 16px);
        transition: border-color .15s, background .15s, box-shadow .15s, transform .12s; }
    .bgm-btn:hover, .bgm-btn[aria-expanded="true"] { background: rgba(244,114,182,.14); border-color: var(--accent-pink, #f472b6); box-shadow: 0 0 10px rgba(244,114,182,.3); }
    .bgm-btn:hover { transform: scale(1.05); }
    .bgm-btn .bgm-eq { display: none; gap: 2px; align-items: flex-end; height: 16px; }
    .bgm-btn .bgm-eq i { width: 3px; border-radius: 2px; background: var(--accent-pink, #f472b6); height: calc(3px + var(--e, 0) * 13px); transition: height .06s linear; }
    .bgm-btn .bgm-eq i:nth-child(1) { --e: var(--e0); } .bgm-btn .bgm-eq i:nth-child(2) { --e: var(--e1); } .bgm-btn .bgm-eq i:nth-child(3) { --e: var(--e2); } .bgm-btn .bgm-eq i:nth-child(4) { --e: var(--e3); }
    .bgm-btn.playing .bgm-ico { display: none; } .bgm-btn.playing .bgm-eq { display: inline-flex; }
    .bgm-btn.playing { border-color: var(--accent-pink, #f472b6); }
    .bgm-btn.waiting .bgm-ico { opacity: .45; }
    .bgm-btn.waiting::after { content: ""; position: absolute; right: 4px; bottom: 4px; width: 6px; height: 6px; border-radius: 50%; background: var(--accent-pink, #f472b6); }
    .bgm-btn.bgm-float { position: fixed; right: 16px; bottom: 16px; z-index: 250; width: 44px; height: 44px; border-radius: 50%; }

    .bgm-pop { position: fixed; z-index: 260; width: min(360px, calc(100vw - 16px)); box-sizing: border-box; border-radius: 18px; overflow: hidden; color: #f4f2f7;
        background: #221c22; border: 1px solid rgba(255,255,255,.1); box-shadow: 0 18px 50px rgba(0,0,0,.55); /* dark in the light theme too, like a player */ font-size: 13px; animation: bgmIn .18s ease-out; }
    .bgm-pop[hidden] { display: none; }
    @keyframes bgmIn { from { opacity: 0; transform: translateY(-6px); } }
    .bgm-pop button { font: inherit; color: inherit; cursor: pointer; }
    .bgm-pop img { display: block; }

    /* not linked yet */
    .bgm-empty { padding: 16px; background: radial-gradient(120% 80% at 100% 0%, rgba(244,114,182,.22), transparent 60%); }
    .bgm-eh { display: flex; align-items: center; gap: 8px; font-size: 15px; margin-bottom: 6px; } .bgm-eh svg { color: var(--accent-pink, #f472b6); }
    .bgm-empty p { margin: 0 0 12px; line-height: 1.5; color: rgba(244,242,247,.68); font-size: 12.5px; }
    .bgm-zone { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 18px 12px; border: 2px dashed rgba(244,114,182,.5); border-radius: 14px; text-align: center;
        background: rgba(244,114,182,.07); }
    .bgm-zone svg { color: var(--accent-pink, #f472b6); }
    .bgm-zone button { background: none; border: 0; text-decoration: underline; color: rgba(244,242,247,.72); padding: 2px 4px; font-size: 12px; }
    .bgm-empty .bgm-hint { margin: 12px 0 0; font-size: 11.5px; }
    .bgm-resume { display: flex; align-items: center; gap: 10px; width: 100%; margin: 0 0 10px; padding: 10px 12px; border-radius: 12px; text-align: left;
        border: 1px solid rgba(244,114,182,.55); background: linear-gradient(135deg, rgba(244,114,182,.22), rgba(192,132,252,.16)); }
    .bgm-resume:hover { background: linear-gradient(135deg, rgba(244,114,182,.32), rgba(192,132,252,.24)); }
    .bgm-resume > svg { flex: none; width: 20px; height: 20px; color: var(--accent-pink, #f472b6); }
    .bgm-resume span { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
    .bgm-resume small { font-size: 11px; color: rgba(244,242,247,.65); overflow-wrap: anywhere; }
    .bgm-note { margin: 0 16px 12px; font-size: 11px; line-height: 1.4; color: rgba(244,242,247,.5); }
    .bgm-msg { margin: 0 16px 14px; color: var(--accent-pink, #f472b6); font-size: 12px; line-height: 1.45; }
    .bgm-empty .bgm-msg { margin: 10px 0 0; }

    .bgm-titles { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
    .bgm-titles b { font-size: 15px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .bgm-titles span { font-size: 12px; color: rgba(244,242,247,.68); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .bgm-titles.center { text-align: center; padding: 2px 18px 0; }
    .bgm-label { position: relative; overflow: hidden; display: grid; place-items: center; background: #3a2f37; color: rgba(255,255,255,.4); }
    .bgm-label img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }

    /* the cover is the record's label; the record turns and the arm lowers while it plays */
    .bgm-deck { position: relative; display: flex; align-items: center; gap: 14px; padding: 18px 16px 10px; background: radial-gradient(140% 100% at 0% 0%, rgba(244,114,182,.16), transparent 60%); }
    .bgm-disc { position: relative; width: 128px; height: 128px; flex: none; border-radius: 50%; display: grid; place-items: center;
        background: repeating-radial-gradient(circle, #111 0 2px, #1c1c1f 2px 4px); box-shadow: 0 8px 22px rgba(0,0,0,.55), inset 0 0 0 2px #000; animation: bgmSpin 3.2s linear infinite; animation-play-state: paused; }
    .bgm-disc::after { content: ""; position: absolute; inset: 0; border-radius: 50%; background: conic-gradient(from 30deg, transparent 0 20%, rgba(255,255,255,.1) 25%, transparent 30% 70%, rgba(255,255,255,.08) 75%, transparent 80%); }
    .bgm-pop.playing .bgm-disc { animation-play-state: running; }
    .bgm-label { width: 52px; height: 52px; border-radius: 50%; box-shadow: 0 0 0 3px #f472b6; }
    .bgm-label::after { content: ""; position: absolute; width: 7px; height: 7px; border-radius: 50%; background: #111; left: 50%; top: 50%; transform: translate(-50%, -50%); }
    .bgm-arm { position: absolute; left: 118px; top: 8px; width: 8px; height: 82px; transform-origin: 4px 4px; transform: rotate(-28deg); transition: transform .6s cubic-bezier(.3,1.4,.5,1); }
    .bgm-arm::before { content: ""; position: absolute; left: 1px; top: 0; width: 6px; height: 74px; border-radius: 3px; background: linear-gradient(90deg, #ddd, #8a8a8f); }
    .bgm-arm::after { content: ""; position: absolute; left: -3px; bottom: 0; width: 14px; height: 12px; border-radius: 3px; background: #f472b6; }
    .bgm-pop.playing .bgm-arm { transform: rotate(4deg); }
    .bgm-side { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 10px; padding-left: 8px; }
    .bgm-side canvas { width: 100%; height: 34px; }
    @keyframes bgmSpin { to { transform: rotate(360deg); } }

    /* the shared controls */
    .bgm-prog { display: flex; align-items: center; gap: 8px; padding: 12px 16px 2px; font-size: 11px; font-variant-numeric: tabular-nums; color: rgba(244,242,247,.6); }
    .bgm-bar { flex: 1; height: 5px; border-radius: 3px; background: rgba(255,255,255,.12); overflow: hidden; cursor: pointer; }
    .bgm-bar i { display: block; height: 100%; width: 0; border-radius: 3px; background: linear-gradient(90deg, #f472b6, #c084fc); }
    .bgm-ctl { display: flex; align-items: center; justify-content: center; gap: 6px; padding: 6px 12px 4px; position: relative; }
    .bgm-ctl button { width: 38px; height: 38px; border-radius: 50%; border: 0; background: none; display: grid; place-items: center; padding: 0; opacity: .85; }
    .bgm-ctl button:hover { background: rgba(255,255,255,.08); opacity: 1; }
    .bgm-ctl button.big { width: 50px; height: 50px; background: linear-gradient(135deg, #f472b6, #c084fc); color: #fff; opacity: 1; box-shadow: 0 6px 18px rgba(244,114,182,.45); }
    .bgm-ctl button.sm { position: absolute; left: 12px; } .bgm-ctl button.on { color: var(--accent-pink, #f472b6); opacity: 1; }
    .bgm-v { position: absolute; right: 12px; display: inline-flex; align-items: center; gap: 4px; opacity: .8; }
    .bgm-vol { width: 56px; accent-color: var(--accent-pink, #f472b6); }
    .bgm-foot { display: flex; align-items: center; gap: 8px; padding: 8px 14px 12px; margin-top: 4px; border-top: 1px solid rgba(255,255,255,.07); font-size: 11.5px; flex-wrap: wrap; }
    .bgm-src { display: inline-flex; border-radius: 999px; background: rgba(255,255,255,.07); padding: 2px; }
    .bgm-src button { border: 0; background: none; padding: 3px 10px; border-radius: 999px; font-size: 11.5px; color: rgba(244,242,247,.72); }
    .bgm-src button[aria-pressed="true"] { background: var(--accent-pink, #f472b6); color: #fff; }
    .bgm-n { color: rgba(244,242,247,.6); }
    .bgm-link { margin-left: auto; display: inline-flex; align-items: center; gap: 4px; border: 0; background: none; padding: 2px 4px; color: rgba(244,242,247,.68); font-size: 11.5px; }
    .bgm-link:hover { color: #fff; }

    .bgm-drop { position: fixed; inset: 0; z-index: 2600; display: grid; place-items: center; background: rgba(10,8,12,.6); backdrop-filter: blur(3px); pointer-events: none; }
    .bgm-drop[hidden] { display: none; }
    .bgm-drop::after { content: attr(data-t); padding: 22px 34px; border: 3px dashed var(--accent-pink, #f472b6); border-radius: 18px; font-size: 20px; font-weight: 700; color: #fff; background: rgba(0,0,0,.4); }
    @media (prefers-reduced-motion: reduce) { .bgm-disc { animation: none; } }
    /* phones have no osu! Songs folder to play from, and the header has no room to spare there (German sign-in label) */
    @media (max-width: 640px) { .bgm-btn:not(.playing):not(.waiting) { display: none; } }
    `;
    function start() { mount(); if (overlay) overlay.dataset.t = L('release'); if (D) fromDesktop(true); else restore(); }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
    window.bgmPlayer = {
        get state() { return { linked: !!lib, queue: queue.length, cur, paused: audio.paused, yielded, userPaused }; },
        _libFromFiles: libFromFiles, _libFromHandle: libFromHandle, _keep: keepHandle, _restore: restore, _link: link, _audio: audio, _open: setOpen,
    };
})();
