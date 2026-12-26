/* The bot's slash commands: names, localized descriptions, options.
   Registered with Discord by scripts/register-discord-commands.mjs, and read
   by /help (discord-interactions.js) so the help text always matches what
   Discord shows in the command picker.

   Command *names* stay English (users type them, and localized names have
   strict charset rules); descriptions and option descriptions are localized
   via description_localizations. Choice names (mode / mods) are
   language-neutral acronyms so they need no localization. */

// id -> { en (base), 'zh-TW', 'zh-CN', ja, fr, de, ru, 'es-ES', ko, pl }
const LOC = {
    cmd_collection: { en: 'Search and show a published osu! collection', 'zh-TW': '搜尋並顯示一份已發佈的 osu! 收藏', 'zh-CN': '搜索并显示一份已发布的 osu! 收藏', ja: '公開された osu! コレクションを検索して表示', fr: 'Rechercher et afficher une collection osu! publiée', de: 'Eine veröffentlichte osu!-Sammlung suchen und anzeigen', ru: 'Найти и показать опубликованную коллекцию osu!', 'es-ES': 'Buscar y mostrar una colección de osu! publicada', ko: '공개된 osu! 컬렉션을 검색하여 표시', pl: "Wyszukaj i pokaż opublikowaną kolekcję osu!" },
    cmd_gallery: { en: 'Browse the latest collections in the gallery', 'zh-TW': '瀏覽收藏廣場最新發佈的收藏', 'zh-CN': '浏览收藏广场最新发布的收藏', ja: 'ギャラリーの最新コレクションを閲覧', fr: 'Parcourir les dernières collections de la galerie', de: 'Die neuesten Sammlungen in der Galerie durchsuchen', ru: 'Просмотр последних коллекций в галерее', 'es-ES': 'Explorar las colecciones más recientes de la galería', ko: '갤러리의 최신 컬렉션 둘러보기', pl: "Przeglądaj najnowsze kolekcje w galerii" },
    cmd_profile: { en: "An osu! player's profile: rank, statistics, top 200, mods and mappers", 'zh-TW': 'osu! 玩家的檔案：排名、統計、Top 200 分析、常用 Mod 與譜師', 'zh-CN': 'osu! 玩家的档案：排名、统计、Top 200 分析、常用 Mod 与谱师', ja: 'osu! プレイヤーのプロフィール：ランク、統計、トップ200、Mod とマッパー', fr: 'Le profil d’un joueur osu! : rang, statistiques, top 200, mods et mappeurs', de: 'Profil eines osu!-Spielers: Rang, Statistik, Top 200, Mods und Mapper', ru: 'Профиль игрока osu!: ранг, статистика, топ-200, моды и мапперы', 'es-ES': 'El perfil de un jugador de osu!: puesto, estadísticas, top 200, mods y mappers', ko: 'osu! 플레이어 프로필: 순위, 통계, 상위 200, 모드와 매퍼', pl: 'Profil gracza osu!: ranking, statystyki, top 200, mody i mapperzy' },
    cmd_recent: { en: "Show a player's most recent score", 'zh-TW': '查看某位玩家最近的一筆成績', 'zh-CN': '查看某位玩家最近的一笔成绩', ja: 'プレイヤーの直近のスコアを表示', fr: "Afficher le dernier score d'un joueur", de: 'Den letzten Score eines Spielers anzeigen', ru: 'Показать последний результат игрока', 'es-ES': 'Mostrar la puntuación más reciente de un jugador', ko: '플레이어의 가장 최근 기록 표시', pl: "Pokaż ostatni wynik gracza" },
    cmd_rs: { en: 'Most recent osu! score (short for /recent)', 'zh-TW': '最近一筆 osu! 成績（/recent 的縮寫）', 'zh-CN': '最近一笔 osu! 成绩（/recent 的缩写）', ja: '直近の osu! スコア（/recent の短縮）', fr: 'Dernier score osu! (raccourci de /recent)', de: 'Letzter osu!-Score (Kurzform von /recent)', ru: 'Последний результат osu! (кратко /recent)', 'es-ES': 'Última puntuación de osu! (atajo de /recent)', ko: '최근 osu! 기록 (/recent 단축)', pl: "Ostatni wynik w osu! (skrót od /recent)" },
    cmd_rt: { en: 'Most recent osu!taiko score', 'zh-TW': '最近一筆 osu!taiko 成績', 'zh-CN': '最近一笔 osu!taiko 成绩', ja: '直近の osu!taiko スコア', fr: 'Dernier score osu!taiko', de: 'Letzter osu!taiko-Score', ru: 'Последний результат osu!taiko', 'es-ES': 'Última puntuación de osu!taiko', ko: '최근 osu!taiko 기록', pl: "Ostatni wynik w osu!taiko" },
    cmd_rc: { en: 'Most recent osu!catch score', 'zh-TW': '最近一筆 osu!catch 成績', 'zh-CN': '最近一笔 osu!catch 成绩', ja: '直近の osu!catch スコア', fr: 'Dernier score osu!catch', de: 'Letzter osu!catch-Score', ru: 'Последний результат osu!catch', 'es-ES': 'Última puntuación de osu!catch', ko: '최근 osu!catch 기록', pl: "Ostatni wynik w osu!catch" },
    cmd_rm: { en: 'Most recent osu!mania score', 'zh-TW': '最近一筆 osu!mania 成績', 'zh-CN': '最近一笔 osu!mania 成绩', ja: '直近の osu!mania スコア', fr: 'Dernier score osu!mania', de: 'Letzter osu!mania-Score', ru: 'Последний результат osu!mania', 'es-ES': 'Última puntuación de osu!mania', ko: '최근 osu!mania 기록', pl: "Ostatni wynik w osu!mania" },
    cmd_skill: {"en": "A player's skill radar: what they are strong and weak at, from their top plays", "zh-TW": "玩家的技能雷達：從最佳成績分析強項和弱項", "zh-CN": "玩家的技能雷达：从最佳成绩分析强项和弱项", "ja": "プレイヤーのスキルレーダー：ベストスコアから得意・苦手を分析", "fr": "Radar de compétences d'un joueur : forces et faiblesses d'après ses meilleurs scores", "de": "Skill-Radar eines Spielers: Stärken und Schwächen aus den besten Scores", "ru": "Радар навыков игрока: сильные и слабые стороны по лучшим результатам", "es-ES": "Radar de habilidades: puntos fuertes y débiles según sus mejores puntuaciones", "ko": "플레이어의 기술 레이더: 최고 기록으로 강점과 약점 분석", "pl": "Radar umiejętności gracza: mocne i słabe strony z najlepszych wyników"},
    opt_skill_compare: {"en": "Compare with this player (osu! name)", "zh-TW": "和這位玩家比較（osu! 名稱）", "zh-CN": "和这位玩家比较（osu! 名称）", "ja": "このプレイヤーと比較（osu! の名前）", "fr": "Comparer avec ce joueur (pseudo osu!)", "de": "Mit diesem Spieler vergleichen (osu!-Name)", "ru": "Сравнить с этим игроком (ник osu!)", "es-ES": "Comparar con este jugador (nombre de osu!)", "ko": "이 플레이어와 비교 (osu! 이름)", "pl": "Porównaj z tym graczem (nazwa osu!)"},
    cmd_versus: { en: 'A video of two scores on the same map, side by side', 'zh-TW': '把同一張圖的兩筆成績錄成對比影片', 'zh-CN': '把同一张图的两笔成绩录成对比视频', ja: '同じ譜面の2つのスコアを比較動画にする', fr: 'Une vidéo de deux scores sur la même map, côte à côte', de: 'Ein Video zweier Scores derselben Map nebeneinander', ru: 'Видео двух результатов на одной карте рядом', 'es-ES': 'Un vídeo de dos puntuaciones del mismo mapa, lado a lado', ko: '같은 맵의 두 기록을 비교 영상으로', pl: "Film z dwoma wynikami na tej samej mapie obok siebie" },
    opt_versus_a: { en: 'First score: osu! score link or ID', 'zh-TW': '第一筆：osu! 成績連結或 ID', 'zh-CN': '第一笔：osu! 成绩链接或 ID', ja: '1つ目：osu! スコアのリンクか ID', fr: 'Premier score : lien ou ID de score osu!', de: 'Erster Score: osu!-Score-Link oder ID', ru: 'Первый результат: ссылка или ID', 'es-ES': 'Primera puntuación: enlace o ID de osu!', ko: '첫 번째 기록: osu! 기록 링크나 ID', pl: "Pierwszy wynik: link lub ID wyniku osu!" },
    opt_versus_b: { en: 'Second score: osu! score link or ID', 'zh-TW': '第二筆：osu! 成績連結或 ID', 'zh-CN': '第二笔：osu! 成绩链接或 ID', ja: '2つ目：osu! スコアのリンクか ID', fr: 'Second score : lien ou ID de score osu!', de: 'Zweiter Score: osu!-Score-Link oder ID', ru: 'Второй результат: ссылка или ID', 'es-ES': 'Segunda puntuación: enlace o ID de osu!', ko: '두 번째 기록: osu! 기록 링크나 ID', pl: "Drugi wynik: link lub ID wyniku osu!" },
    cmd_help: { en: 'How to use this bot: every command', 'zh-TW': '這個 bot 怎麼用：所有指令一覽', 'zh-CN': '这个 bot 怎么用：所有指令一览', ja: 'このボットの使い方：全コマンド一覧', fr: 'Comment utiliser ce bot : toutes les commandes', de: 'So benutzt du diesen Bot: alle Befehle', ru: 'Как пользоваться ботом: все команды', 'es-ES': 'Cómo usar este bot: todos los comandos', ko: '이 봇 사용법: 모든 명령어', pl: "Jak używać bota: wszystkie komendy" },
    cmd_top: { en: "Show a player's best scores", 'zh-TW': '查看某位玩家的最佳成績', 'zh-CN': '查看某位玩家的最佳成绩', ja: 'プレイヤーのベストスコアを表示', fr: "Afficher les meilleurs scores d'un joueur", de: 'Die Bestscores eines Spielers anzeigen', ru: 'Показать лучшие результаты игрока', 'es-ES': 'Mostrar las mejores puntuaciones de un jugador', ko: '플레이어의 최고 기록 표시', pl: "Pokaż najlepsze wyniki gracza" },
    cmd_map: { en: "Show a beatmap's info and PP values", 'zh-TW': '顯示一張圖譜的資訊與 PP 值', 'zh-CN': '显示一张谱面的信息与 PP 值', ja: '譜面の情報と PP 値を表示', fr: "Afficher les infos et les valeurs de PP d'une beatmap", de: 'Infos und PP-Werte einer Beatmap anzeigen', ru: 'Показать сведения о карте и значения PP', 'es-ES': 'Mostrar la info y los valores de PP de un beatmap', ko: '비트맵 정보와 PP 값 표시', pl: "Pokaż informacje i wartości PP beatmapy" },
    cmd_practice: { en: 'Turn your top plays into a practice pool (.osdb, any mode)', 'zh-TW': '把你的 top play 變成一份練習圖池（.osdb，四模式）', 'zh-CN': '把你的 top play 变成一份练习图池（.osdb，四模式）', ja: '上位プレイから練習プールを作成（.osdb、全モード）', fr: 'Transformer tes meilleurs scores en pool d\'entraînement (.osdb, tous modes)', de: 'Aus deinen Top-Plays einen Übungspool machen (.osdb, alle Modi)', ru: 'Собрать тренировочный пул из лучших результатов (.osdb, любой режим)', 'es-ES': 'Convierte tus mejores scores en un pool de práctica (.osdb, cualquier modo)', ko: '상위 기록으로 연습 풀 만들기 (.osdb, 모든 모드)', pl: "Zamień najlepsze wyniki w pulę treningową (.osdb, każdy tryb)" },
    opt_practice_target: { en: 'Target total PP (given = goal pool; omitted = break into your top 100)', 'zh-TW': '目標總 PP（有填 = 目標圖池；不填 = 突破你的 top 100）', 'zh-CN': '目标总 PP（有填 = 目标图池；不填 = 突破你的 top 100）', ja: '目標合計 PP（指定 = 目標プール、省略 = トップ100 突破）', fr: 'PP total visé (rempli = pool objectif ; vide = entrer dans ton top 100)', de: 'Ziel-Gesamt-PP (angegeben = Ziel-Pool; leer = in deine Top 100)', ru: 'Целевой суммарный PP (задан = пул под цель; пусто = попасть в топ-100)', 'es-ES': 'PP total objetivo (con valor = pool objetivo; vacío = entrar en tu top 100)', ko: '목표 총 PP (입력 시 목표 풀; 생략 시 상위 100 진입)', pl: "Docelowe łączne PP (podane = pula do celu; brak = wejście do top 100)" },
    cmd_leaderboard: { en: "A beatmap's global top 10, with replay videos", 'zh-TW': '一張圖譜的全球前 10 名，可以做重播影片', 'zh-CN': '一张谱面的全球前 10 名，可以做回放视频', ja: '譜面の世界トップ 10（リプレイ動画付き）', fr: "Le top 10 mondial d'une beatmap, avec vidéos de replay", de: 'Die globalen Top 10 einer Beatmap, mit Replay-Videos', ru: 'Мировой топ-10 карты с видео реплеев', 'es-ES': 'El top 10 mundial de un beatmap, con vídeos de repeticiones', ko: '비트맵의 글로벌 상위 10위 (리플레이 영상 포함)', pl: "Globalne top 10 beatmapy, z filmami z powtórek" },
    cmd_mappool: { en: 'Browse official World Cup mappools', 'zh-TW': '瀏覽官方世界盃圖池', 'zh-CN': '浏览官方世界杯图池', ja: '公式ワールドカップのマッププールを閲覧', fr: 'Parcourir les mappools officiels des World Cup', de: 'Offizielle World-Cup-Mappools durchsuchen', ru: 'Просмотр официальных маппулов World Cup', 'es-ES': 'Explorar los mappools oficiales de la World Cup', ko: '공식 월드컵 맵풀 둘러보기', pl: "Przeglądaj oficjalne mappoole World Cup" },
    cmd_tourneypool: { en: 'Browse community-shared tournament mappools', 'zh-TW': '瀏覽社群共享的賽事圖池', 'zh-CN': '浏览社群共享的赛事图池', ja: 'コミュニティ共有の大会マッププールを閲覧', fr: 'Parcourir les mappools de tournoi partagés par la communauté', de: 'Von der Community geteilte Turnier-Mappools durchsuchen', ru: 'Просмотр турнирных маппулов от сообщества', 'es-ES': 'Explorar los mappools de torneo compartidos por la comunidad', ko: '커뮤니티가 공유한 토너먼트 맵풀 둘러보기', pl: "Przeglądaj turniejowe mappoole udostępnione przez społeczność" },
    opt_tourneypool_name: { en: 'Tournament (start typing to search; omit to browse the list)', 'zh-TW': '賽事（開始輸入以搜尋；省略則瀏覽清單）', 'zh-CN': '赛事（开始输入以搜索；省略则浏览列表）', ja: '大会（入力して検索、省略で一覧を閲覧）', fr: 'Tournoi (tapez pour chercher ; vide = parcourir la liste)', de: 'Turnier (tippen zum Suchen; leer = Liste durchsuchen)', ru: 'Турнир (вводите для поиска; пусто — список)', 'es-ES': 'Torneo (escribe para buscar; vacío = ver la lista)', ko: '토너먼트 (입력하여 검색; 생략 시 목록 보기)', pl: "Turniej (zacznij pisać, aby wyszukać; pomiń, aby zobaczyć listę)" },
    opt_tourneypool_round: { en: 'Round name (omit to list all rounds)', 'zh-TW': '輪次名稱（省略則列出所有輪次）', 'zh-CN': '轮次名称（省略则列出所有轮次）', ja: 'ラウンド名（省略で全ラウンド一覧）', fr: 'Nom du round (vide = tous les rounds)', de: 'Rundenname (leer = alle Runden)', ru: 'Название раунда (пусто = все раунды)', 'es-ES': 'Nombre de la ronda (vacío = todas)', ko: '라운드 이름 (생략 시 전체 목록)', pl: "Nazwa rundy (pomiń, aby wypisać wszystkie rundy)" },
    opt_tourneypool_mode: { en: 'Filter the list by game mode', 'zh-TW': '依遊戲模式篩選清單', 'zh-CN': '按游戏模式筛选列表', ja: 'ゲームモードで一覧を絞り込む', fr: 'Filtrer la liste par mode de jeu', de: 'Liste nach Spielmodus filtern', ru: 'Фильтр списка по режиму игры', 'es-ES': 'Filtrar la lista por modo de juego', ko: '게임 모드로 목록 필터', pl: "Filtruj listę według trybu gry" },
    opt_tourneypool_source: { en: 'Filter the list by where the pool came from', 'zh-TW': '依圖池來源篩選清單', 'zh-CN': '按图池来源筛选列表', ja: 'プールの出所で一覧を絞り込む', fr: 'Filtrer la liste par provenance du pool', de: 'Liste nach Pool-Herkunft filtern', ru: 'Фильтр списка по источнику маппула', 'es-ES': 'Filtrar la lista por origen del pool', ko: '풀 출처로 목록 필터', pl: "Filtruj listę według źródła poola" },
    cmd_skin: { en: "Search the site's skin library", 'zh-TW': '搜尋站內皮膚庫', 'zh-CN': '搜索站内皮肤库', ja: 'サイトのスキンライブラリを検索', fr: 'Rechercher dans la bibliothèque de skins du site', de: 'Die Skin-Bibliothek der Seite durchsuchen', ru: 'Поиск в библиотеке скинов сайта', 'es-ES': 'Buscar en la biblioteca de skins del sitio', ko: '사이트의 스킨 라이브러리 검색', pl: "Przeszukaj bibliotekę skinów strony" },
    cmd_farm: { en: 'Draw a map from the farm-maps database', 'zh-TW': '從農分圖資料庫抽一張圖', 'zh-CN': '从农分图数据库抽一张图', ja: '効率譜面データベースから1譜面を抽選', fr: 'Tirer une map dans la base de farm maps', de: 'Eine Map aus der Farm-Maps-Datenbank ziehen', ru: 'Выбрать карту из базы фарм-карт', 'es-ES': 'Sacar un mapa de la base de farm maps', ko: '파밍 맵 데이터베이스에서 맵 뽑기', pl: "Wylosuj mapę z bazy map do farmienia" },
    cmd_link: { en: 'Link your Discord account to an osu! account', 'zh-TW': '把你的 Discord 帳號綁定一個 osu! 帳號', 'zh-CN': '把你的 Discord 账号绑定一个 osu! 账号', ja: 'Discord アカウントと osu! アカウントを連携', fr: 'Lier votre compte Discord à un compte osu!', de: 'Dein Discord-Konto mit einem osu!-Konto verknüpfen', ru: 'Привязать аккаунт Discord к аккаунту osu!', 'es-ES': 'Vincular tu cuenta de Discord a una cuenta de osu!', ko: 'Discord 계정을 osu! 계정과 연동', pl: "Połącz konto Discord z kontem osu!" },
    cmd_unlink: { en: 'Unlink your osu! account', 'zh-TW': '解除 osu! 帳號綁定', 'zh-CN': '解除 osu! 账号绑定', ja: 'osu! アカウントの連携を解除', fr: 'Dissocier votre compte osu!', de: 'Verknüpfung deines osu!-Kontos aufheben', ru: 'Отвязать аккаунт osu!', 'es-ES': 'Desvincular tu cuenta de osu!', ko: 'osu! 계정 연동 해제', pl: "Odłącz konto osu!" },
    cmd_mode: { en: 'Set your main mode: /profile, /recent and /top use it when no mode is picked', 'zh-TW': '設定你的主要模式：/profile、/recent、/top 沒選模式時就用它', 'zh-CN': '设置你的主要模式：/profile、/recent、/top 没选模式时就用它', ja: 'メインモードを設定：/profile・/recent・/top でモード未指定のときに使います', fr: 'Choisir ton mode principal : /profile, /recent et /top l’utilisent si aucun mode n’est choisi', de: 'Hauptmodus festlegen: /profile, /recent und /top nutzen ihn, wenn kein Modus gewählt ist', ru: 'Выбрать основной режим: /profile, /recent и /top используют его, если режим не указан', 'es-ES': 'Elige tu modo principal: /profile, /recent y /top lo usan si no eliges modo', ko: '주 모드 설정: /profile, /recent, /top에서 모드를 안 고르면 이걸 써요', pl: 'Ustaw główny tryb: /profile, /recent i /top go używają, gdy nie wybierzesz trybu' },
    opt_mode_main: { en: 'Your main mode ("Reset" = back to osu!)', 'zh-TW': '你的主要模式（「Reset」= 回到 osu!）', 'zh-CN': '你的主要模式（「Reset」= 回到 osu!）', ja: 'メインモード（「Reset」= osu! に戻す）', fr: 'Ton mode principal (« Reset » = retour à osu!)', de: 'Dein Hauptmodus („Reset“ = zurück zu osu!)', ru: 'Основной режим («Reset» = снова osu!)', 'es-ES': 'Tu modo principal ("Reset" = volver a osu!)', ko: '주 모드 ("Reset" = osu!로 되돌리기)', pl: 'Twój główny tryb („Reset” = z powrotem osu!)' },
    cmd_language: { en: 'Choose the language the bot replies to you in', 'zh-TW': '選擇 bot 回覆你時使用的語言', 'zh-CN': '选择 bot 回复你时使用的语言', ja: 'ボットの返信言語を選ぶ', fr: 'Choisir la langue des réponses du bot', de: 'Sprache wählen, in der der Bot dir antwortet', ru: 'Выбрать язык ответов бота', 'es-ES': 'Elegir el idioma de las respuestas del bot', ko: '봇이 답할 언어 선택', pl: "Wybierz język, w którym bot ci odpowiada" },
    opt_language_lang: { en: 'Language ("Auto" = follow your Discord client)', 'zh-TW': '語言（「Auto」= 跟隨你的 Discord 介面）', 'zh-CN': '语言（「Auto」= 跟随你的 Discord 界面）', ja: '言語（「Auto」= Discord の設定に従う）', fr: 'Langue (« Auto » = suit votre client Discord)', de: 'Sprache („Auto" = folgt deinem Discord-Client)', ru: 'Язык («Auto» = как в клиенте Discord)', 'es-ES': 'Idioma ("Auto" = sigue tu cliente de Discord)', ko: '언어 ("Auto" = Discord 클라이언트 설정)', pl: "Język („Auto” = jak twój klient Discord)" },

    opt_username: { en: 'osu! name or ID (omit to use your linked account)', 'zh-TW': 'osu! 名稱或 ID（省略則用 /link 綁定的帳號）', 'zh-CN': 'osu! 名称或 ID（省略则用 /link 绑定的账号）', ja: 'osu! 名または ID（省略で /link 連携済みアカウント）', fr: 'Nom ou ID osu! (vide = compte lié)', de: 'osu!-Name oder ID (leer = verknüpftes Konto)', ru: 'Имя или ID osu! (пусто — привязанный аккаунт)', 'es-ES': 'Nombre o ID de osu! (vacío = cuenta vinculada)', ko: 'osu! 이름 또는 ID (생략 시 연동된 계정)', pl: "Nazwa lub ID w osu! (pomiń, aby użyć połączonego konta)" },
    opt_mode: { en: 'Game mode (default osu!)', 'zh-TW': '遊戲模式（預設 osu!）', 'zh-CN': '游戏模式（默认 osu!）', ja: 'ゲームモード（既定 osu!）', fr: 'Mode de jeu (défaut osu!)', de: 'Spielmodus (Standard osu!)', ru: 'Режим игры (по умолчанию osu!)', 'es-ES': 'Modo de juego (por defecto osu!)', ko: '게임 모드 (기본 osu!)', pl: "Tryb gry (domyślnie osu!)" },
    opt_collection_query: { en: 'Publisher name, collection ID or category keyword', 'zh-TW': '發佈者名稱、收藏 ID 或分類關鍵字', 'zh-CN': '发布者名称、收藏 ID 或分类关键字', ja: '公開者名・コレクション ID・カテゴリのキーワード', fr: "Nom d'auteur, ID de collection ou mot-clé", de: 'Name, Sammlungs-ID oder Kategorie-Stichwort', ru: 'Имя автора, ID коллекции или ключевое слово', 'es-ES': 'Nombre, ID de colección o palabra clave', ko: '게시자 이름, 컬렉션 ID 또는 카테고리 키워드', pl: "Nazwa autora, ID kolekcji lub słowo z kategorii" },
    opt_page: { en: 'Page number (from 1)', 'zh-TW': '頁碼（從 1 開始）', 'zh-CN': '页码（从 1 开始）', ja: 'ページ番号（1 から）', fr: 'Numéro de page (à partir de 1)', de: 'Seitenzahl (ab 1)', ru: 'Номер страницы (с 1)', 'es-ES': 'Número de página (desde 1)', ko: '페이지 번호 (1부터)', pl: "Numer strony (od 1)" },
    opt_recent_index: { en: 'Which score (1 = newest, up to 50)', 'zh-TW': '第幾筆（1 = 最新，最多 50）', 'zh-CN': '第几笔（1 = 最新，最多 50）', ja: '何番目か（1 = 最新、最大 50）', fr: 'Quel score (1 = plus récent, jusqu à 50)', de: 'Welcher Score (1 = neuester, bis 50)', ru: 'Какой результат (1 = последний, до 50)', 'es-ES': 'Qué puntuación (1 = más reciente, hasta 50)', ko: '몇 번째 (1 = 최신, 최대 50)', pl: "Który wynik (1 = najnowszy, do 50)" },
    opt_top_index: { en: 'Show one play in detail (1-200; omit for the whole list)', 'zh-TW': '看第幾名的單筆詳情（1–200；省略則列出全部，一頁 10 首）', 'zh-CN': '看第几名的单笔详情（1–200；省略则列出全部，一页 10 首）', ja: '指定順位の詳細（1–200、省略で一覧）', fr: 'Un score en détail (1-200 ; vide = toute la liste)', de: 'Einen Play im Detail (1-200; leer = ganze Liste)', ru: 'Один результат подробно (1–200; пусто — весь список)', 'es-ES': 'Una jugada en detalle (1-200; vacío = toda la lista)', ko: '한 기록 자세히 보기 (1–200, 생략하면 전체 목록)', pl: 'Jeden wynik szczegółowo (1-200; puste = cała lista)' },
    opt_map_query: { en: 'osu! beatmap link or ID', 'zh-TW': 'osu! 圖譜連結或 ID', 'zh-CN': 'osu! 谱面链接或 ID', ja: 'osu! 譜面リンクまたは ID', fr: 'Lien ou ID de beatmap osu!', de: 'osu!-Beatmap-Link oder ID', ru: 'Ссылка на карту osu! или ID', 'es-ES': 'Enlace o ID de beatmap de osu!', ko: 'osu! 비트맵 링크 또는 ID', pl: "Link lub ID beatmapy osu!" },
    opt_mappool_edition: { en: 'Edition (e.g. OWC/2024)', 'zh-TW': '賽事版本（例如 OWC/2024）', 'zh-CN': '赛事版本（例如 OWC/2024）', ja: '大会（例：OWC/2024）', fr: 'Édition (ex. OWC/2024)', de: 'Ausgabe (z. B. OWC/2024)', ru: 'Турнир (напр. OWC/2024)', 'es-ES': 'Edición (p. ej. OWC/2024)', ko: '대회 (예: OWC/2024)', pl: "Edycja (np. OWC/2024)" },
    opt_mappool_round: { en: 'Round name (omit to list all rounds)', 'zh-TW': '輪次名稱（省略則列出所有輪次）', 'zh-CN': '轮次名称（省略则列出所有轮次）', ja: 'ラウンド名（省略で全ラウンド一覧）', fr: 'Nom du round (vide = tous les rounds)', de: 'Rundenname (leer = alle Runden)', ru: 'Название раунда (пусто = все раунды)', 'es-ES': 'Nombre de la ronda (vacío = todas)', ko: '라운드 이름 (생략 시 전체 목록)', pl: "Nazwa rundy (pomiń, aby wypisać wszystkie rundy)" },
    opt_skin_query: { en: 'Skin name or author', 'zh-TW': '皮膚名稱或作者', 'zh-CN': '皮肤名称或作者', ja: 'スキン名または作者', fr: 'Nom du skin ou auteur', de: 'Skin-Name oder Autor', ru: 'Название скина или автор', 'es-ES': 'Nombre del skin o autor', ko: '스킨 이름 또는 제작자', pl: "Nazwa skina lub autor" },
    opt_farm_mods: { en: 'Mod combo (default NM; ignored for mania)', 'zh-TW': 'mod 組合（預設 NM；mania 無 mod 加成，此選項會被忽略）', 'zh-CN': 'mod 组合（默认 NM；mania 无 mod 加成，此选项会被忽略）', ja: 'mod 構成（既定 NM、mania は無視）', fr: 'Combo de mods (défaut NM ; ignoré en mania)', de: 'Mod-Kombi (Standard NM; für mania ignoriert)', ru: 'Комбо модов (по умолч. NM; для mania игнор.)', 'es-ES': 'Combo de mods (por defecto NM; ignorado en mania)', ko: 'mod 조합 (기본 NM; mania 는 무시)', pl: "Kombinacja modów (domyślnie NM; ignorowane w mania)" },
    opt_pp_min: { en: 'Minimum PP (for the chosen mods)', 'zh-TW': '最低 PP（依所選 mod 計算）', 'zh-CN': '最低 PP（按所选 mod 计算）', ja: '最低 PP（選択した mod 基準）', fr: 'PP minimum (pour les mods choisis)', de: 'Minimum-PP (für die gewählten Mods)', ru: 'Минимальный PP (для выбранных модов)', 'es-ES': 'PP mínimo (para los mods elegidos)', ko: '최소 PP (선택한 mod 기준)', pl: "Minimalne PP (dla wybranych modów)" },
    opt_pp_max: { en: 'Maximum PP (with only min given, auto = min-min×1.4)', 'zh-TW': '最高 PP（只給 min 時自動抓 min ~ min×1.4）', 'zh-CN': '最高 PP（只给 min 时自动取 min ~ min×1.4）', ja: '最高 PP（min のみ指定で自動 min ~ min×1.4）', fr: 'PP maximum (avec seul min : auto min-min×1.4)', de: 'Maximum-PP (nur min: auto min-min×1.4)', ru: 'Максимальный PP (только min: авто min-min×1.4)', 'es-ES': 'PP máximo (solo con min: auto min-min×1.4)', ko: '최대 PP (min 만 입력 시 자동 min ~ min×1.4)', pl: "Maksymalne PP (gdy podane tylko min: auto = min×1,4)" },
    opt_server: { en: 'Server: official osu! (default), Akatsuki or Mamestagram', 'zh-TW': '伺服器：官方 osu!（預設）、Akatsuki 或 Mamestagram', 'zh-CN': '服务器：官方 osu!（默认）、Akatsuki 或 Mamestagram', ja: 'サーバー：公式 osu!（既定）、Akatsuki、Mamestagram', fr: 'Serveur : osu! officiel (défaut), Akatsuki ou Mamestagram', de: 'Server: offizielles osu! (Standard), Akatsuki oder Mamestagram', ru: 'Сервер: официальный osu! (по умолч.), Akatsuki или Mamestagram', 'es-ES': 'Servidor: osu! oficial (por defecto), Akatsuki o Mamestagram', ko: '서버: 공식 osu!(기본), Akatsuki 또는 Mamestagram', pl: "Serwer: oficjalne osu! (domyślnie), Akatsuki lub Mamestagram" },
    opt_type: { en: 'Private servers only: Vanilla (default), Relax or Autopilot', 'zh-TW': '只限私服：一般（預設）、Relax 或 Autopilot', 'zh-CN': '仅限私服：一般（默认）、Relax 或 Autopilot', ja: 'プライベートサーバーのみ：通常（既定）、Relax、Autopilot', fr: 'Serveurs privés seulement : Vanilla (défaut), Relax ou Autopilot', de: 'Nur private Server: Vanilla (Standard), Relax oder Autopilot', ru: 'Только приватные серверы: Vanilla (по умолч.), Relax или Autopilot', 'es-ES': 'Solo servidores privados: Vanilla (por defecto), Relax o Autopilot', ko: '사설 서버 전용: 일반(기본), Relax 또는 Autopilot', pl: "Tylko serwery prywatne: Vanilla (domyślnie), Relax lub Autopilot" },
    opt_link_username: { en: 'osu! name or ID', 'zh-TW': 'osu! 名稱或 ID', 'zh-CN': 'osu! 名称或 ID', ja: 'osu! 名または ID', fr: 'Nom ou ID osu!', de: 'osu!-Name oder ID', ru: 'Имя или ID osu!', 'es-ES': 'Nombre o ID de osu!', ko: 'osu! 이름 또는 ID', pl: "Nazwa lub ID w osu!" },

    cmd_collect_channel: { en: 'Build a .osdb collection from osu! links posted in this channel', 'zh-TW': '從這個頻道貼過的 osu! 連結組成一份 .osdb 收藏', 'zh-CN': '从这个频道贴过的 osu! 链接组成一份 .osdb 收藏', ja: 'このチャンネルの osu! リンクから .osdb コレクションを作成', fr: 'Créer une collection .osdb à partir des liens osu! de ce salon', de: 'Aus den osu!-Links in diesem Kanal eine .osdb-Sammlung bauen', ru: 'Собрать .osdb-коллекцию из ссылок osu! в этом канале', 'es-ES': 'Crear una colección .osdb con los enlaces de osu! de este canal', ko: '이 채널의 osu! 링크로 .osdb 컬렉션 만들기', pl: "Zrób kolekcję .osdb z linków osu! wysłanych na tym kanale" },
    opt_collect_count: { en: 'How many recent messages to scan (default 100, max 300)', 'zh-TW': '掃描最近幾則訊息（預設 100，最多 300）', 'zh-CN': '扫描最近几条消息（默认 100，最多 300）', ja: 'スキャンする直近メッセージ数（既定 100、最大 300）', fr: 'Nombre de messages récents à scanner (défaut 100, max 300)', de: 'Wie viele letzte Nachrichten scannen (Standard 100, max 300)', ru: 'Сколько последних сообщений сканировать (по умолч. 100, макс 300)', 'es-ES': 'Cuántos mensajes recientes escanear (por defecto 100, máx 300)', ko: '스캔할 최근 메시지 수 (기본 100, 최대 300)', pl: "Ile ostatnich wiadomości przeszukać (domyślnie 100, maks. 300)" },
    cmd_follow: { en: 'Get a DM when someone updates their published collection', 'zh-TW': '有人更新已發佈的收藏時私訊通知你', 'zh-CN': '有人更新已发布的收藏时私信通知你', ja: '公開コレクションの更新時に DM で通知', fr: 'Recevoir un MP quand quelqu\'un met à jour sa collection', de: 'DM erhalten, wenn jemand seine Sammlung aktualisiert', ru: 'Получать ЛС при обновлении чужой опубликованной коллекции', 'es-ES': 'Recibir un MD cuando alguien actualice su colección publicada', ko: '누군가 공개 컬렉션을 업데이트하면 DM 받기', pl: "Dostań wiadomość, gdy ktoś zaktualizuje opublikowaną kolekcję" },
    cmd_unfollow: { en: 'Stop following a publisher', 'zh-TW': '取消追蹤某位發佈者', 'zh-CN': '取消关注某位发布者', ja: '発行者のフォローを解除', fr: 'Ne plus suivre un auteur', de: 'Einem Ersteller nicht mehr folgen', ru: 'Отписаться от автора', 'es-ES': 'Dejar de seguir a un autor', ko: '게시자 팔로우 해제', pl: "Przestań obserwować autora" },
    cmd_following: { en: 'List the publishers you follow', 'zh-TW': '列出你追蹤中的發佈者', 'zh-CN': '列出你关注中的发布者', ja: 'フォロー中の発行者一覧', fr: 'Lister les auteurs que tu suis', de: 'Ersteller auflisten, denen du folgst', ru: 'Список авторов, на которых вы подписаны', 'es-ES': 'Listar los autores que sigues', ko: '팔로우 중인 게시자 목록', pl: "Lista obserwowanych autorów" },
    cmd_submit: { en: 'Server event: hand in a replay (.osr); the result comes as a DM', 'zh-TW': '伺服器活動：交重播檔（.osr），結果會私訊給你', 'zh-CN': '服务器活动：交回放文件（.osr），结果会私信给你', ja: 'サーバーイベント：リプレイ（.osr）を提出、結果は DM で届きます', fr: 'Événement du serveur : remettre un replay (.osr), résultat en MP', de: 'Server-Event: Replay (.osr) einreichen, Ergebnis per DM', ru: 'Событие сервера: сдать реплей (.osr), результат придёт в ЛС', 'es-ES': 'Evento del servidor: entrega un replay (.osr), el resultado llega por MD', ko: '서버 이벤트: 리플레이(.osr) 제출, 결과는 DM으로', pl: "Wydarzenie serwera: oddaj powtórkę (.osr); wynik przyjdzie prywatnie" },
    opt_submit_replay: { en: 'Your replay file (.osr)', 'zh-TW': '你的重播檔（.osr）', 'zh-CN': '你的回放文件（.osr）', ja: 'リプレイファイル（.osr）', fr: 'Ton fichier replay (.osr)', de: 'Deine Replay-Datei (.osr)', ru: 'Файл реплея (.osr)', 'es-ES': 'Tu archivo de replay (.osr)', ko: '리플레이 파일(.osr)', pl: "Twój plik powtórki (.osr)" },
    opt_submit_test: { en: 'Practice round (doesn\'t count; open until the event starts)', 'zh-TW': '練習回合（不算分，開放到活動開始）', 'zh-CN': '练习回合（不算分，开放到活动开始）', ja: '練習ラウンド（集計なし、イベント開始まで）', fr: 'Manche d’entraînement (ne compte pas, jusqu’au début de l’événement)', de: 'Übungsrunde (zählt nicht, bis zum Start des Events)', ru: 'Тренировочный раунд (не засчитывается, до начала события)', 'es-ES': 'Ronda de práctica (no cuenta, hasta que empiece el evento)', ko: '연습 라운드(점수 없음, 이벤트 시작 전까지)', pl: "Runda treningowa (nie liczy się; otwarta do startu wydarzenia)" },
    cmd_render_skin: { en: "The skin the bot records your 🎬 videos with (attach a .osk)", 'zh-TW': "bot 幫你錄 🎬 影片時用的皮膚（附上 .osk）", 'zh-CN': "bot 帮你录 🎬 视频时用的皮肤（附上 .osk）", ja: "bot が 🎬 動画を録画するときのスキン（.osk を添付）", fr: "Le skin avec lequel le bot enregistre tes vidéos 🎬 (joins un .osk)", de: "Der Skin für deine 🎬-Videos vom Bot (.osk anhängen)", ru: "Скин для ваших 🎬-видео от бота (прикрепите .osk)", 'es-ES': "El skin con el que el bot graba tus vídeos 🎬 (adjunta un .osk)", ko: "bot이 🎬 영상을 녹화할 때 쓸 스킨(.osk 첨부)", pl: "Skin, z którym bot nagrywa twoje filmy 🎬 (dołącz .osk)" },
    opt_render_skin_file: { en: "Your skin file (.osk, up to 100 MB); leave out to see your skins", 'zh-TW': "你的皮膚檔（.osk，最多 100 MB）；不附就列出目前的", 'zh-CN': "你的皮肤文件（.osk，最多 100 MB）；不附就列出目前的", ja: "スキンファイル（.osk、最大 100 MB）。省略すると現在の設定を表示", fr: "Ton fichier de skin (.osk, 100 Mo max) ; sans fichier, liste tes skins", de: "Deine Skin-Datei (.osk, bis 100 MB); ohne Datei werden deine Skins gezeigt", ru: "Файл скина (.osk, до 100 МБ); без файла — список ваших скинов", 'es-ES': "Tu archivo de skin (.osk, hasta 100 MB); sin archivo muestra tus skins", ko: "스킨 파일(.osk, 최대 100 MB). 비워 두면 현재 스킨 목록", pl: "Twój plik skina (.osk, do 100 MB); pomiń, aby zobaczyć swoje skiny" },
    opt_render_skin_mode: { en: "Only for this mode (leave out: all four)", 'zh-TW': "只設這個模式（不選：四個模式都套用）", 'zh-CN': "只设这个模式（不选：四个模式都套用）", ja: "このモードだけ（省略：全モード）", fr: "Seulement ce mode (sans : les quatre)", de: "Nur dieser Modus (ohne: alle vier)", ru: "Только этот режим (без него — все четыре)", 'es-ES': "Solo este modo (sin él: los cuatro)", ko: "이 모드만(비우면 네 모드 모두)", pl: "Tylko dla tego trybu (pomiń: wszystkie cztery)" },
    opt_render_skin_remove: { en: "Go back to the default skin", 'zh-TW': "改回預設皮膚", 'zh-CN': "改回默认皮肤", ja: "デフォルトスキンに戻す", fr: "Revenir au skin par défaut", de: "Zurück zum Standard-Skin", ru: "Вернуть стандартный скин", 'es-ES': "Volver al skin por defecto", ko: "기본 스킨으로 되돌리기", pl: "Wróć do domyślnego skina" },
    opt_follow_query: { en: 'Publisher name or collection ID', 'zh-TW': '發佈者名稱或收藏 ID', 'zh-CN': '发布者名称或收藏 ID', ja: '発行者名またはコレクション ID', fr: "Nom d'auteur ou ID de collection", de: 'Name oder Sammlungs-ID des Erstellers', ru: 'Имя автора или ID коллекции', 'es-ES': 'Nombre del autor o ID de la colección', ko: '게시자 이름 또는 컬렉션 ID', pl: "Nazwa autora lub ID kolekcji" },
};

// -> { description, description_localizations }
function d(id) {
    const row = LOC[id];
    const { en, ...rest } = row;
    return { description: en, description_localizations: rest };
}

const MODE_CHOICES = [
    { name: 'osu!', value: 'osu' },
    { name: 'osu!taiko', value: 'taiko' },
    { name: 'osu!catch', value: 'fruits' },
    { name: 'osu!mania', value: 'mania' },
];
const usernameOpt = { type: 3, name: 'username', required: false, ...d('opt_username') };
const modeOpt = { type: 3, name: 'mode', required: false, choices: MODE_CHOICES, ...d('opt_mode') };
// private servers (owner 2026-12-11): netlify/functions/_private-scores.js
const serverOpt = { type: 3, name: 'server', required: false, choices: [{ name: 'osu! (official)', value: 'osu' }, { name: 'Akatsuki', value: 'akatsuki' }, { name: 'Mamestagram', value: 'mamestagram' }], ...d('opt_server') };
const typeOpt = { type: 3, name: 'type', required: false, choices: [{ name: 'Vanilla', value: 'vanilla' }, { name: 'Relax', value: 'relax' }, { name: 'Autopilot', value: 'autopilot' }], ...d('opt_type') };

// Option types: 3 = STRING, 4 = INTEGER, 5 = BOOLEAN.
const commands = [
    { name: 'collection', ...d('cmd_collection'), options: [{ type: 3, name: 'query', required: true, autocomplete: true, ...d('opt_collection_query') }] },
    { name: 'gallery', ...d('cmd_gallery'), options: [{ type: 4, name: 'page', required: false, ...d('opt_page') }] },
    { name: 'profile', ...d('cmd_profile'), options: [usernameOpt, modeOpt, serverOpt, typeOpt] },
    { name: 'recent', ...d('cmd_recent'), options: [usernameOpt, modeOpt, { type: 4, name: 'index', required: false, ...d('opt_recent_index') }, serverOpt, typeOpt] },
    { name: 'rs', ...d('cmd_rs'), options: [usernameOpt, { type: 4, name: 'index', required: false, ...d('opt_recent_index') }, serverOpt, typeOpt] },
    { name: 'rt', ...d('cmd_rt'), options: [usernameOpt, { type: 4, name: 'index', required: false, ...d('opt_recent_index') }, serverOpt, typeOpt] },
    { name: 'rc', ...d('cmd_rc'), options: [usernameOpt, { type: 4, name: 'index', required: false, ...d('opt_recent_index') }, serverOpt, typeOpt] },
    { name: 'rm', ...d('cmd_rm'), options: [usernameOpt, { type: 4, name: 'index', required: false, ...d('opt_recent_index') }, serverOpt, typeOpt] },
    { name: 'top', ...d('cmd_top'), options: [usernameOpt, modeOpt, { type: 4, name: 'index', required: false, ...d('opt_top_index') }, serverOpt, typeOpt] },
    { name: 'map', ...d('cmd_map'), options: [{ type: 3, name: 'query', required: true, ...d('opt_map_query') }] },
    { name: 'leaderboard', ...d('cmd_leaderboard'), options: [{ type: 3, name: 'query', required: true, ...d('opt_map_query') }, modeOpt] },
    {
        name: 'submit', ...d('cmd_submit'),
        options: [{ type: 11, name: 'replay', required: true, ...d('opt_submit_replay') }, { type: 5, name: 'test', required: false, ...d('opt_submit_test') }],
    },
    {
        name: 'render-skin', ...d('cmd_render_skin'),
        options: [
            { type: 11, name: 'file', required: false, ...d('opt_render_skin_file') },
            { type: 3, name: 'mode', required: false, ...d('opt_render_skin_mode'), choices: [{ name: 'osu!', value: 'osu' }, { name: 'osu!taiko', value: 'taiko' }, { name: 'osu!catch', value: 'fruits' }, { name: 'osu!mania', value: 'mania' }] },
            { type: 5, name: 'remove', required: false, ...d('opt_render_skin_remove') },
        ],
    },
    {
        name: 'mappool', ...d('cmd_mappool'),
        options: [
            { type: 3, name: 'edition', required: true, autocomplete: true, ...d('opt_mappool_edition') },
            { type: 3, name: 'round', required: false, autocomplete: true, ...d('opt_mappool_round') },
        ],
    },
    {
        // All optional, so registration order = the order Discord shows them.
        // Filters first (pick mode, then the tournament list is already
        // narrowed), then the specific pickers.
        name: 'tourneypool', ...d('cmd_tourneypool'),
        options: [
            {
                type: 3, name: 'mode', required: false, ...d('opt_tourneypool_mode'),
                choices: [
                    { name: 'osu!', value: 'standard' },
                    { name: 'osu!taiko', value: 'taiko' },
                    { name: 'osu!catch', value: 'catch' },
                    { name: 'osu!mania', value: 'mania' },
                    { name: 'All modes', value: 'all' },
                ],
            },
            {
                // Only wyBin for now — re-add Forum / Custom once there are
                // enough hand-added pools of those kinds to be worth filtering.
                type: 3, name: 'source', required: false, ...d('opt_tourneypool_source'),
                choices: [
                    { name: 'wyBin', value: 'wybin' },
                ],
            },
            { type: 3, name: 'tournament', required: false, autocomplete: true, ...d('opt_tourneypool_name') },
            { type: 3, name: 'round', required: false, autocomplete: true, ...d('opt_tourneypool_round') },
        ],
    },
    { name: 'skin', ...d('cmd_skin'), options: [{ type: 3, name: 'query', required: true, ...d('opt_skin_query') }] },
    // /farm and /practice were retired with the site's Farm Maps tab
    // (2026-10); registering without them removes them from Discord.
    { name: 'collect-channel', ...d('cmd_collect_channel'), options: [{ type: 4, name: 'count', required: false, ...d('opt_collect_count') }] },
    { name: 'follow', ...d('cmd_follow'), options: [{ type: 3, name: 'query', required: true, autocomplete: true, ...d('opt_follow_query') }] },
    { name: 'unfollow', ...d('cmd_unfollow'), options: [{ type: 3, name: 'query', required: true, autocomplete: true, ...d('opt_follow_query') }] },
    { name: 'following', ...d('cmd_following') },
    { name: 'link', ...d('cmd_link'), options: [{ type: 3, name: 'username', required: true, ...d('opt_link_username') }, serverOpt] },
    { name: 'unlink', ...d('cmd_unlink') },
    // the main mode (owner's friend 2026-12-18: no picking catch on every /top)
    { name: 'mode', ...d('cmd_mode'), options: [{ type: 3, name: 'mode', required: true, ...d('opt_mode_main'), choices: [...MODE_CHOICES, { name: 'Reset', value: 'reset' }] }] },
    {
        name: 'language', ...d('cmd_language'),
        options: [{
            type: 3, name: 'lang', required: true, ...d('opt_language_lang'),
            choices: [
                { name: 'Auto (Discord client)', value: 'auto' },
                { name: 'English', value: 'en' },
                { name: '繁體中文', value: 'zh' },
                { name: '简体中文', value: 'zhs' },
                { name: '日本語', value: 'ja' },
                { name: 'Français', value: 'fr' },
                { name: 'Deutsch', value: 'de' },
                { name: 'Русский', value: 'ru' },
                { name: 'Español', value: 'es' },
                { name: '한국어', value: 'ko' },
                { name: 'Polski', value: 'pl' },
            ],
        }],
    },
    { name: 'skill', ...d('cmd_skill'), options: [usernameOpt, modeOpt, { type: 3, name: 'compare', required: false, ...d('opt_skill_compare') }] },
    { name: 'versus', ...d('cmd_versus'), options: [{ type: 3, name: 'score_a', required: true, ...d('opt_versus_a') }, { type: 3, name: 'score_b', required: true, ...d('opt_versus_b') }] },
    { name: 'help', ...d('cmd_help') },
];

module.exports = { LOC, commands };
