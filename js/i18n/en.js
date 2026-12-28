I18N.en = {
    site_brand_sub: "osu! collections · scores · replays",
    title: "Hanabi — osu! collections · scores · replays", site_title: "Hanabi", site_tagline: 'Build your very own song collection',
    site_like_login_required: 'Sign in with osu! to like the site (once per osu! account)', site_like_label: 'Like', site_like_title: 'Like this site if you enjoy it!', site_changelog_label: 'Updates', site_changelog_title: 'What changed in this deployment', site_support_label: 'Support', site_share_label: 'Share', site_share_title: 'Share this site with friends', site_share_copied: 'Site link copied!', site_share_text: 'Build your very own osu! song collection!',
    pwa_install_btn_title: 'Add to home screen (works offline)',
    site_update_btn_title: 'An update is available, click to update', site_update_available: 'A new version of the site is available — click to reload and get the latest version',
    maintenance_banner_text: 'This site is currently being updated — if you run into any questions or bugs, please get in touch!',
    page_refresh_btn_title: 'Refresh page',
    volume_fab_title: 'Adjust preview volume',
    nav_chat: 'Chat Room',
    nav_dm: 'Direct Messages',
    chat_page_title: 'Chat Room',
    chat_page_hint: "Chat with other players, look for teammates, share maps — paste an osu! beatmap link and it turns into a card you can add to your collection with one click.",
    chat_empty: 'Nobody has said anything yet — be the first!', chat_load_fail: 'Failed to load the chat room, try again later',
    chat_input_placeholder: 'Type a message...', chat_send_btn: 'Send',
    chat_emoji_btn_title: 'Emoji', chat_emoji_recent: 'Recent',
    chat_edit_btn_title: 'Edit', chat_edited_marker: '(edited)',
    chat_edit_save: 'Save', chat_edit_cancel: 'Cancel', chat_edit_fail: 'Edit failed, try again',
    chat_attach_btn_title: 'Attach image / GIF', chat_media_remove_title: 'Remove image',
    chat_media_too_big: 'Image is too large (max 4 MB)', chat_media_bad_type: 'Only PNG, JPEG, GIF or WebP images',
    chat_media_upload_fail: 'Image upload failed, try again', chat_media_disabled: 'Image uploads are currently disabled',
    chat_login_required: 'Log in with osu! to chat',
    chat_reply_btn_title: 'Reply to this message', chat_reply_cancel_title: 'Cancel reply',
    chat_view_profile_title: "View this player's osu! profile",
    chat_translate_btn_title: 'Translate this message', chat_translate_hide_title: 'Hide translation',
    chat_translate_loading: 'Translating...', chat_translate_fail: 'Translation failed, try again later', chat_translate_same_lang: 'This message is already in your language', chat_translate_unchanged: 'The translation came back the same as the original',
    chat_replying_to: 'Replying to {name}: {content}',
    chat_delete_btn_title: 'Delete this message', chat_delete_confirm: 'Delete this message?', chat_delete_fail: 'Delete failed',
    chat_add_to_collection_btn: 'Add to collection',
    chat_rate_limited: "You're sending messages too fast, slow down", chat_send_fail: 'Failed to send, try again later',

    dm_page_title: 'Direct Messages', dm_page_hint: 'One-on-one chat with other players.',
    dm_new_username_placeholder: 'Enter a username to start a conversation...', dm_start_btn: 'Start conversation',
    dm_login_required: 'Log in with osu! to use direct messages',
    dm_empty: 'No conversations yet — enter a username to send your first message!',
    dm_thread_empty: 'No messages yet — say hi!',
    dm_back_btn: 'Back',
    dm_self_error: "You can't message yourself",

    site_howto_title: 'What every page and button does', site_howto_label: 'User Guide',
    nav_howto: 'User Guide',
    howto_page_title: 'User Guide', howto_page_hint: 'Grouped the same way as the site menu — what every page and button does, and how to use it.',
    howto_group_global: 'Site-wide',
    howto_manual_body: `
        <div class="howto-group" id="howto-global">
            <h3 class="howto-group-title">Site-wide</h3>
            <p class="howto-tab-desc">Controls available from any page, mostly clustered in the header's two corners.</p>
            <div class="howto-feat"><b>🖼 Custom header banner</b><span>Change banner, at the bottom right of the site header, puts a picture you like behind the header (shrunk automatically, 15 MB max); the slider next to it moves the visible part up or down, and ↶ resets it. The picture stays in this device’s browser.</span></div>
            <div class="howto-feat"><b>Theme colour</b><span>Top-right palette icon. Pick one of 12 preset colours or your own, and the whole site’s accent follows; “Reset to default” goes back to the default pink. Remembered in this browser.</span></div>
            <div class="howto-feat"><b>Font</b><span>The same 🎨 menu changes the font of the whole site: Sans, Rounded, Serif, Handwritten or Pixel. The font is downloaded the first time and then kept in this browser; Default downloads nothing.</span></div>
            <div class="howto-feat"><b>Add to home screen</b><span>Top-left, only shown where the browser supports it. Installs the site as an app icon with a basic offline screen.</span></div>
            <div class="howto-feat"><b>Site update available</b><span>Top-left / a floating bar at the bottom, only appears when a new version is detected — click it to reload.</span></div>
            <div class="howto-feat"><b>Global search</b><span>Top-right magnifier, or press <b>/</b> or <b>Ctrl+K</b>. Searches your collection, the catalog, and World Cup mappools at once. A collection result opens the page holding that map and highlights it; a catalog result filters by title and highlights that map; a mappool result opens that edition.</span></div>
            <div class="howto-feat"><b>Notification bell</b><span>Top-right. Tracked players' PP changes, unread DMs, etc. show up here — with push notifications on, you'll get them even with the site closed.</span></div>
            <div class="howto-feat"><b>osu! login</b><span>Top-right. Sign in with your osu! account — chatting, DMs, publishing to the gallery, cloud skin backup, and one-click favorites/most-played import all need this first.</span></div>
            <div class="howto-feat"><b>Language switch</b><span>Top-right globe icon — 9 languages supported, remembered after you pick one.</span></div>
            <div class="howto-feat"><b>♪ Background music</b><span>Top right, next to the language picker. Drag your osu! Songs folder onto the page (can’t find it? In osu!’s settings, click “Open osu! folder”) and your collection plays one song after another, or switch to all songs; with shuffle, previous / next, volume and your keyboard’s media keys. The files are only read by your browser, never uploaded. It fades out while a preview, replay or video plays and comes back afterwards. After a reload, drag the folder in again.</span></div>
            <div class="howto-feat"><b>☰ Menu</b><span>Top-right, the main nav on mobile, listing every tab. On a wide desktop screen the common tabs show directly, no need to open it.</span></div>
            <div class="howto-feat"><b>Volume</b><span>Bottom-right speaker — controls the preview-playback volume on collection cards.</span></div>
            <div class="howto-feat"><b>Refresh</b><span>Bottom-right — reloads the whole page.</span></div>
            <div class="howto-feat"><b>Like / User Guide / Share</b><span>Three buttons right under the site title: Like adds to the site's like count; User Guide is this page; Share copies a link to send to friends.</span></div>
        </div>

        <div class="howto-group" id="howto-core">
            <h3 class="howto-group-title">Core features</h3>

            <div class="howto-tab">
                <div class="howto-tab-title">Collection <small>default home page</small></div>
                <p class="howto-tab-desc">Manage your own osu! library: add, categorize, export back to the game, or diff against an old backup.</p>
                <div class="howto-feat"><b>Add a beatmap</b><span>Paste the map's ID or osu! URL (beatmapsets/... or /b/... both work) and click Add.</span></div>
                <div class="howto-feat"><b>Import/export (6 buttons)</b><span>Left to right: Copy a share link → Download a preview PNG card → Export as collection.db to drop straight into osu!. Signed in with osu!, your collection syncs to the cloud and follows you to any device.</span></div>
                <div class="howto-feat"><b>Tools & settings</b><span>Refresh all maps' data → 📅 Year in review → ⇄ Compare with a friend → 📊 Stats dashboard (with 8 collection achievement badges) → ✨ Collection wizard (see below) → Mark as played / one-click import favorites & most-played (login required) → 📁 Upload your osu!.db to mark which maps you already have (osu! stable only) → 🔒 Set a password, required for later edit/publish actions.</span></div>
                <div class="howto-feat"><b>Search / filter / sort</b><span>Search by title or artist; filter by language, genre, source, or artist; sort by star rating.</span></div>
                <div class="howto-feat"><b>Batch-download this list's files</b><span>Downloads every map in the current tab/search/filter view (every page, not just the visible one) as .osz, one at a time, via a no-login mirror — no app to install. The same button pauses/resumes mid-run without cutting off whatever's downloading. Once done, select them all in your file manager and drag the lot into osu! to import.</span></div>
                <div class="howto-feat"><b>Download the sets you don’t have yet</b><span>Appears once you’ve picked your osu!.db, labelled with how many sets in the current list your osu! doesn’t have. Downloads only those and skips the rest, with the same pause/resume. After importing them into osu!, pick your osu!.db again to update the count.</span></div>
                <div class="howto-feat"><b>Copy !mp map</b><span>Every card has a ⚔ button that copies that map as an <code>!mp map</code> line — be the host in an osu! multiplayer lobby and paste it to set the map. <code>/map</code> in the Discord bot shows the same line.</span></div>
                <div class="howto-feat"><b>Category tabs</b><span>Besides the fixed Favorites/All Songs/Standard/Taiko/Catch/Mania tabs, the gear beside Folders in the left column opens "Manage categories" to add your own; the folder list can be searched, sorted by name or size, and 📌 pins one to the top.</span></div>
                <div class="howto-feat"><b>Explore more</b><span>4 shortcut cards at the bottom, jumping to other common tabs.</span></div>
                <div class="howto-feat"><b>View / grouping</b><span>Next to the sort menu you can switch between Cards and 3D CD shelf (every map is a CD; click one to open it) and turn on Group by artist: every artist with two or more songs gets a group, the rest go under Other artists. Your choice is remembered on this device.</span></div>
                <div class="howto-feat"><b>★ Note & rating</b><span>The ★ button on a card lets you give the song 1–5 stars and write a note (why you collected it, anything). Rated or noted cards show a ★ at the bottom right; you can filter by rating, sort by My rating, and search also matches note text. Notes stay in your browser: publishing to the gallery never includes them, the cloud sync (when signed in) keeps them.</span></div>
                <div class="howto-feat"><b>📅 Year in review</b><span>Pick a year to see how many songs you collected, the change from the year before, your busiest month and day, most collected artists, language split, songs per month, and the first and last song of the year; Download card saves it as a PNG to share.</span></div>
                <div class="howto-feat"><b>⇄ Compare with a friend</b><span>Enter a friend’s osu! name, ID or gallery link (they need to have published to the gallery) to see your similarity, artists you both love, and three lists: theirs only, in common, yours only. Songs only they have can be added one by one or all at once. A gallery detail window also has Compare with mine.</span></div>
                <div class="howto-feat"><b>✨ Collection wizard</b><span>Actually two tools in one: ① generate categories from your account (favorites/most-played/best/recent/a specific mapper) ② health check (finds duplicates, deleted, unranked, or difficulty-count-changed maps). Both only merge in, never overwrite your existing collection.</span></div>
            </div>

            <div class="howto-tab">
                <div class="howto-tab-title">Public Gallery</div>
                <p class="howto-tab-desc">Publish your organized collection publicly, or browse others' and import them directly. Each osu! account can publish only one.</p>
                <div class="howto-feat"><b>Publish / unpublish</b><span>Login required. Publishing sends your current collection to the gallery; publishing again overwrites the old one instead of creating a second entry.</span></div>
                <div class="howto-feat"><b>Search / sort / filter</b><span>Search by player name or tag; sort by recent/❤ most liked/set count/highest rating; or show only ones you've liked.</span></div>
                <div class="howto-feat"><b>Collection detail</b><span>Click a card to open it: browse by mode/category tab, one-click import, copy a share link — once logged in, also "Overlay my scores" (marks your own grade + a grade breakdown on every map) and "Copy embed code" for an iframe to paste into a forum/blog post. A comments section sits below — anyone logged in can comment, and deletion is allowed for the commenter or that collection's publisher.</span></div>
            </div>

            <div class="howto-tab">
                <div class="howto-tab-title">Skin Gallery</div>
                <p class="howto-tab-desc">Share real in-game skin screenshots so others can see how a skin actually looks before picking it.</p>
                <div class="howto-feat"><b>Share my skin screenshot</b><span>Fill in a name and author (optional), provide a download link or .osk file (at least one), pick the mode, upload a screenshot, and publish.</span></div>
                <div class="howto-feat"><b>Browse / filter</b><span>Search by name or author, filter by mode, sort by recent or most liked, or show only ones you liked or uploaded.</span></div>
            </div>

            <div class="howto-tab">
                <div class="howto-tab-title">Chat Room</div>
                <p class="howto-tab-desc">A public chat room shared by every visitor.</p>
                <div class="howto-feat"><b>Posting</b><span>Login required. Paste an osu! beatmap link and it automatically becomes a card with a one-click "add to collection" button.</span></div>
                <div class="howto-feat"><b>Per-message actions</b><span>Click the avatar/name to open that player's osu! profile, see their country flag, tap 🌐 to translate into your current interface language, reply to a message, or delete (your own messages, or any if you're the site owner).</span></div>
            </div>

            <div class="howto-tab">
                <div class="howto-tab-title">Direct Messages</div>
                <p class="howto-tab-desc">A private 1:1 conversation with one player, invisible to everyone else.</p>
                <div class="howto-feat"><b>Start a conversation</b><span>Login required. Enter their osu! username and click "Start conversation".</span></div>
                <div class="howto-feat"><b>Conversation list / unread</b><span>Unread counts also show as a badge next to "DM" in the ☰ menu. Opening a conversation shows the thread; "Back" returns to the list.</span></div>
            </div>
        
            <div class="howto-tab">
                <div class="howto-tab-title">Replays <small>nav “Replays”</small></div>
                <p class="howto-tab-desc">Watch osu! replays on the site (all four modes), compare two side by side, or record one into a video for Discord.</p>
                <div class="howto-feat"><b>Players</b><span>Top players worldwide (or in a country you pick); open a player for their best or recent scores. ▶ plays a score with an online replay, ⚔ compares it with someone else on the same map. The search box also takes a score link.</span></div>
                <div class="howto-feat"><b>The player</b><span>Click the picture to pause; the menu resumes, restarts or loads another replay. Arrow keys step through it. “Skin · settings” picks a skin from My skins, sizes the judgements and combo, and sets music and effect volume.</span></div>
                <div class="howto-feat"><b>Compare</b><span>Put two scores (links or .osr files) in the Compare tab, or press ⚔ in the player to pick an opponent from the leaderboard. Same map, same speed. It looks like a tournament broadcast and ends with both ranking screens side by side; the volume menu plays the left player’s hit sounds, the right one’s, or both on separate ears.</span></div>
                <div class="howto-feat"><b>Upload · Recently watched</b><span>Drop an .osr file or paste a score link to play it; Recently watched on the right keeps the last 12 replays this browser played, one click to reopen.</span></div>
                <div class="howto-feat"><b>🎬 Record a video (Discord)</b><span>Under a score from the Discord bot, press “🎬 Record a video” and open the link: your browser records the replay with this player and your skin into a 720p video and posts it back in the channel. Keep the tab open while it records; videos are kept 30 days.</span></div>
            </div>
        </div>

        <div class="howto-group" id="howto-tools">
            <h3 class="howto-group-title">Toolbox</h3>

            <div class="howto-tab">
                <div class="howto-tab-title">Catalog</div>
                <p class="howto-tab-desc">A browser for the entire ranked catalog, sliced by artist/language/genre/source/feat.</p>
                <div class="howto-feat"><b>Filter combos</b><span>The four dropdowns can be combined, plus a mode filter and an "include 18+ tagged" toggle, with four sort options.</span></div>
                <div class="howto-feat"><b>➕ Create a collection from this filter</b><span>Only enables once your filters return results — one click turns the whole filtered result into a new category in your collection; check "Make it a dynamic category" to later pull in newly-ranked maps matching the same filter with one click.</span></div>
            
                <div class="howto-feat"><b>Ranked / Loved</b><span>The mark in each cover’s bottom-right corner shows the status — blue chevrons for ranked, a pink heart for loved. The status dropdown above narrows the list to one of them.</span></div>
            </div>

            <div class="howto-tab">
                <div class="howto-tab-title">World Cup Mappools</div>
                <p class="howto-tab-desc">Official mappools from every OWC/TWC/MWC (4K・7K)/CWC.</p>
                <div class="howto-feat"><b>Pick an edition / round</b><span>Mode tab → edition list → pick one to browse by round, each map labeled with its mod.</span></div>
                <div class="howto-feat"><b>➕ Add to collection</b><span>Add the whole edition, or just one round — no need to take the whole thing.</span></div>
            </div>

            <div class="howto-tab">
                <div class="howto-tab-title">Community mappools</div>
                <p class="howto-tab-desc">Tournament pools put together by players, kept separate from the official World Cup ones.</p>
                <div class="howto-feat"><b>Create / join a tournament</b><span>Sign-in required. Start one yourself, or add pools to a tournament that already exists.</span></div>
                <div class="howto-feat"><b>Rounds and pools</b><span>Split by round — Qualifiers, Group stage, Round of 16 and so on. Every map can be previewed, copied by ID or downloaded.</span></div>
                <div class="howto-feat"><b>Automatic pickup</b><span>Public tournaments that have filled their pool on wyBin are crawled in periodically. Nothing you created by hand is overwritten.</span></div>
            </div>

            <div class="howto-tab">
                <div class="howto-tab-title">PP Lookup</div>
                <p class="howto-tab-desc">Look up any player's (including your own) PP, or compare two side by side.</p>
                <div class="howto-feat"><b>Look up your osu! PP</b><span>Enter a username or ID and search. Results include all-mode stats, a PP history chart, a track button, and "Generate stats card"; tabs below: recent plays / top plays / PP goal / medals / grade history.</span></div>
                <div class="howto-feat"><b>⚔ Two-player comparison</b><span>Fill in two usernames/IDs and click Compare: see an overview and overlaid PP charts first, then "Top play comparison" lists both players' best scores side by side below.</span></div>
            </div>
        </div>

        <div class="howto-group" id="howto-resources">
            <h3 class="howto-group-title">Resources</h3>

            <div class="howto-tab">
                <div class="howto-tab-title">My Skins <small>a different tab from "Skin Gallery"</small></div>
                <p class="howto-tab-desc">Your private skin storage, not shown publicly — use "Skin Gallery" for that instead.</p>
                <div class="howto-feat"><b>Upload / download</b><span>Uploaded .osk files live in this browser only — switching devices or clearing browser data loses them; download anytime to get them back.</span></div>
                <div class="howto-feat"><b>☁️ Cloud backup</b><span>Only appears when logged in. Up to 30 files, 4MB each; "Restore locally" adds it back to the list above.</span></div>
            </div>

            <div class="howto-tab">
                <div class="howto-tab-title">News</div>
                <p class="howto-tab-desc">A list of official osu! changelog posts — browse only, no actions needed.</p>
            </div>

            <div class="howto-tab">
                <div class="howto-tab-title">Tournaments</div>
                <p class="howto-tab-desc">Combines the official forum's Tournaments section with wyBin's community listings (unofficial events — confirm the organizer's own rules before signing up).</p>
                <div class="howto-feat"><b>Mode filter</b><span>Mode is auto-detected from the title's keywords; posts it can't recognize only show up under "All".</span></div>
            </div>

            <div class="howto-tab">
                <div class="howto-tab-title">Resources</div>
                <p class="howto-tab-desc">A list of recommended community tools that didn't need rebuilding here — browse only.</p>
            </div>

            <div class="howto-tab">
                <div class="howto-tab-title">Feedback</div>
                <p class="howto-tab-desc">A feedback form. Write your thoughts and submit — only the site owner sees it, other visitors never do.</p>
            </div>

            <div class="howto-tab">
                <div class="howto-tab-title">BBCode editor</div>
                <p class="howto-tab-desc">For writing an osu! profile or a forum post — type on the left, see it rendered on the right.</p>
                <div class="howto-feat"><b>Toolbar</b><span>Buttons for bold, italic, underline, strikethrough, colour, size, links, images, centring, lists, quotes, code and spoiler boxes.</span></div>
                <div class="howto-feat"><b>Copy BBCode</b><span>One click copies the whole source, ready to paste into osu!.</span></div>
            </div>
        </div>
    `,

    global_search_title: 'Search everything', global_search_placeholder: 'Search songs, mappools, my collection...', select_language: 'Select language', lang_quick_title: "Switch to {lang} (L key)", lang_quick_to_en: "Switched to English, press L to go back to {lang}", lang_quick_back: "Back to {lang}, press L for English",
    global_search_section_collection: 'My Collection', global_search_section_catalog: 'Catalog', global_search_section_mappools: 'World Cup Mappools',
    global_search_empty: 'No matching results',
    track_player_btn: '+ Track', untrack_player_btn: 'Untrack',
    track_done: "Added to your watchlist — we'll notify you when their PP changes", untrack_done: 'Removed from your watchlist',
    push_enable: 'Enable push notifications', push_disable: 'Disable push notifications', push_on: "Push on — we'll notify you when a tracked player's PP changes, even with the site closed", push_off: 'Push notifications turned off', push_blocked: 'Your browser has blocked notifications — enable them in its settings', push_fail: 'Could not subscribe to push — try again later',
    tracked_players_title: 'Tracked players', tracked_players_empty: "You're not tracking anyone yet — look someone up and hit \"Track\" to get notified when their PP changes",
    notif_bell_title: 'Notifications', notif_clear_btn: 'Clear all', notif_empty: 'No notifications yet',
    contact_info_title: 'Contact info', accent_picker_title: 'Customise accent colour', accent_picker_custom: 'Custom colour', season_switch: 'Seasonal decorations', font_picker: 'Font', font_default: 'Default', font_sans: 'Sans', font_osu: 'osu! style', font_round: 'Rounded', font_serif: 'Serif', font_hand: 'Handwritten', font_pixel: 'Pixel', accent_picker_reset: 'Reset to default',
    notif_pp_changed_detail: '{sign}{delta}pp (now {pp}pp)', notif_tournament_new_title: 'New tournament post',
    back_to_main: 'Back to Hanabiの小天地',
    nav_collection: 'Collection', nav_lookup: 'PP Lookup', nav_skins: 'Skins', nav_updates: "osu! news",  nav_tournaments: 'Tournaments', nav_resources: 'Resources', nav_bbcode: "BBCode editor", nav_feedback: 'Suggestions', nav_menu_open: 'Open menu', nav_more: 'More', nav_menu_title: 'Menu', nav_group_core: 'Core', nav_group_tools: 'Tools', nav_group_resources: 'Resources',
    lang_unspecified: 'Unspecified', lang_english: 'English', lang_japanese: 'Japanese', lang_chinese: 'Chinese', lang_instrumental: 'Instrumental', lang_korean: 'Korean', lang_french: 'French', lang_german: 'German', lang_swedish: 'Swedish', lang_spanish: 'Spanish', lang_italian: 'Italian', lang_russian: 'Russian', lang_polish: 'Polish', lang_other: 'Other', lang_unknown: 'Unlabeled', osu_lang_filter_all: 'All languages', stats_dashboard_langs_title: 'Language mix',
    osu_genre_filter_all: 'All genres', osu_source_filter_all: 'All sources', osu_source_filter_none: '(No source)', genre_unspecified: 'Unspecified', genre_video_game: 'Video Game', genre_anime: 'Anime', genre_rock: 'Rock', genre_pop: 'Pop', genre_other: 'Other', genre_novelty: 'Novelty', genre_hiphop: 'Hip Hop', genre_electronic: 'Electronic', genre_metal: 'Metal', genre_classical: 'Classical', genre_folk: 'Folk', genre_jazz: 'Jazz',
    osu_artist_filter_all: 'All artists',
    updates_title: 'News', updates_loading: 'Loading news...', updates_empty: 'No news right now', updates_load_fail: 'Failed to load news, please try again later',
    load_fail_osu: 'Could not load (osu! is not responding right now)',
    retry_btn: 'Retry',
    tournaments_title: 'Tournaments', tournaments_hint: "Community tournaments from the official \"Tournaments\" subforum and the wyBin platform — these aren't official events, so check each organizer's rules before signing up.", tournaments_filter_hint: 'Gamemode is guessed from the title — threads that don\'t match a mode only show under "All".', osu_filter_all: 'All', tournament_source_forum: 'Forum', tournament_rank_label: 'Eligible rank', tournament_rank_all: 'All ranks', tournament_rank_open: 'Open rank', tournament_rank_worldcup: 'World Cup', tournament_rank_digit: '{n}-digit', tournament_rank_unknown: 'Unstated',
    feedback_title: 'Suggestions & Improvements', feedback_hint: "Think something on this site could be better? Let me know here — only I can see your message, other visitors can't.", feedback_placeholder: 'Write your suggestion...', feedback_submit: 'Send', feedback_success: "Sent! The site owner’s reply will show under “My suggestions” below and in the notification bell.",
    skins_title: 'My Skins', skins_hint: "Upload osu! skin files (.osk) you want to keep, and download them again anytime. Files are stored only in this browser, never uploaded to any server by default — switching devices or clearing browser data will lose them. Log in with osu! to optionally back up skins under 4MB to the cloud.", skins_list_title: 'Saved Skins',
    skins_backup_btn: 'Back up to cloud', skins_backup_title: 'Cloud Backup',
    skins_backup_hint: 'Just for you — up to 30 skins, each under 4MB. "Restore to device" adds it back to the list above.',
    skins_backup_login_required: 'Log in with osu! to use cloud backup', skins_backup_too_large: 'This skin exceeds {limit}MB, so it can only stay on this device',
    skins_backup_done: 'Backed up to the cloud', skins_backup_fail: 'Cloud backup failed, please try again later', skins_backup_empty: 'No skins backed up to the cloud yet',
    skins_backup_restore: 'Restore to device', skins_backup_restored: 'Restored to this device', skins_by_author: 'by {author}',
    skins_empty: 'No skins saved yet', skins_download: 'Download', skins_delete: 'Delete', skins_delete_confirm: 'Delete this skin file?',
    skins_upload_done: 'Added {n} file(s)', skins_upload_fail: 'Failed to upload "{n}"', skins_load_fail: 'Failed to load the skins list — check that your browser allows local storage',

    osu_title: 'Add Beatmap', osu_placeholder: "ID or osu! link", osu_add: 'Add',
    osu_password: 'Set a collection password\nPublishing to the gallery and importing / exporting will then ask for it',
    osu_refresh_all_title: 'Re-fetch the latest data for every map (star rating, status)',
    tools_group_io: 'Import / export', tools_group_tools: 'Tools & settings',
    howto_summary: 'How does this work?',
    howto_db: '<ol><li>Sort your maps into categories first (the tabs on the right, or auto-generate them in Collection Tools)</li><li>Optional — to keep the collections already on your PC: pick your osu! folder’s collection.db under “Merge existing collection.db” below</li><li>Click “Export collection.db” to download</li><li>Close osu!, then copy the downloaded collection.db into your osu! install folder (replacing the old one)</li><li>Open osu! — your collections are in the game’s Collections list</li></ol><p>.osdb carries beatmap IDs for Collection Manager / osu!Stats, so it needs no per-map hashes.</p>',
    howto_ctools: '<ol><li>Log in with osu! first (top right)</li><li>Generate categories from your account: favourites / most-played / top plays / recent / a specific mapper</li><li>Health check: find duplicates, deleted, non-ranked and diff-count-changed maps</li><li>Everything merges into your collection — then use “Export to osu! Collection” to take it back to the game</li></ol>',
    osu_all_songs: 'All songs', osu_fav: 'Favorites', osu_empty_collection: 'No beatmaps yet', osu_empty_hint: 'Enter a Beatmap ID above to start!', osu_empty_banner_hint: 'Once you collect some, a banner made from your beatmap covers appears at the top of the collection.',
    hero_pitch: 'One place to organise your osu! collection: import from the game, auto-build categories from your scores, export straight back to the game.',
    hero_feat_import: "Import the game's collection.db / .osdb", hero_feat_generate: 'Build categories from your osu! account', hero_feat_share: 'Share collections (with preview cards)',
    hero_stat_collections: '{n} public collections', hero_stat_likes: '❤ {n}',
    hero_stat_farm: '{n}+ maps indexed',
    hero_v2_stat: '{n} sets · {c} categories',
    hero_login_cta: 'Log in with osu! to pull in your favourites',
    digest_title: 'Since you were away', digest_pp: 'PP {d} (since {from})', digest_notifs: '{n} new updates',
    digest_practice: '{name} {d}pp · {hits}/{total} in your top 100',
    digest_on_this_day: '{years} year(s) ago today, you added "{title}"',
    digest_logged_out: 'Log in and this shows your PP changes and tracked player activity',
    digest_welcome: 'Welcome, {name}! You’re now tracking yourself — we’ll notify you when your PP changes',
    digest_welcome_import: 'Import favourites / most-played',
    digest_streak: '{n}-day improvement streak 🔥',
    digest_goal: 'Goal {target}pp — {remaining} to go ({pct}%)',
    digest_goal_done: '🎉 Goal reached: {target}pp!',
    explore_title: 'Explore more',
    trending_title: 'Trending new songs',
    explore_lookup_d: 'Your total PP, a daily progress curve, compare with friends',
    explore_farm_d: 'A high-pp farm-map list tuned to your bracket',
    explore_gallery_d: 'Browse public collections, import one with a click',
    
    
    explore_tourney_d: 'Community tournaments from the forum + wyBin',
    osu_empty_fav: 'No favorites yet', osu_empty_fav_hint: 'Click ♥ on beatmaps to add favorites!',
    osu_category_add_prompt: 'Enter new category name:', osu_category_rename_prompt: 'Rename category:',
    osu_category_delete_confirm: 'Delete this category? (Beatmaps stay in your collection — only the tag is removed.)', osu_deleted: 'Removed "{n}"', osu_undo: 'Undo',
    osu_category_add_title: 'Add category', osu_category_rename_title: 'Rename', osu_category_delete_title: 'Delete category',
    osu_category_btn_title: 'Assign to categories...', osu_category_picker_title: 'Choose categories',
    osu_fav_btn_title: 'Add to favorites', osu_unfav_btn_title: 'Remove from favorites', osu_delete_btn_title: 'Remove',
    osu_category_picker_empty: 'No categories yet — click + to add one!', osu_empty_category: 'No beatmaps in this category yet',
    osu_category_manage_title: 'Manage Categories',
    osu_searching: 'Searching...', osu_not_found: 'Beatmap not found. Please check the ID or URL.',
    osu_input_error: 'Enter a Beatmap ID, Set ID, or osu! URL',
    osu_already_exists: '"{n}" is already in your collection', osu_added: 'Added "{n}" to {m} ({k} difficulties)',
    osu_refreshing: 'Refreshing...', osu_refresh_done: 'Updated {n} beatmaps', osu_refresh_fail: 'Refresh failed',
    osu_password_prompt: 'Enter password to modify:', osu_password_wrong: 'Wrong password!',
    osu_set_password: 'Set osu! collection password (leave empty for no protection):',
    osu_confirm_password: 'Confirm password:', osu_password_mismatch: 'Passwords do not match. Cancelled.',
    osu_password_set: 'Password set successfully!',
    osu_copied: 'Copied!', mapped_by: 'mapped by {n}',
    osu_page_title: "Hanabi — osu! collections · scores · replays", lookup_mode_single: 'Personal lookup', lookup_mode_compare: 'Compare two', visitor_lookup_title: 'Look Up Your osu! PP', visitor_lookup_placeholder: 'Enter osu! username or ID', visitor_lookup_btn: 'Search', osu_login_btn: 'Login with osu!', osu_logout_btn: 'Log out', osu_login_fail: 'osu! login failed, please try again',
    osu_profile_import_confirm: 'Found your osu! account. Import your favourite beatmaps plus your 50 most-played into your collection? (Nothing existing is overwritten.)',
    osu_profile_import_btn_title: 'Pull favourites / most-played from your osu! account\nNeeds login; only adds maps you don’t have, never overwrites',
    osu_profile_importing: 'Importing from your osu! profile... {done}/{total}',
    osu_profile_import_fail: "Couldn't read your osu! profile, please try again later",
    osu_profile_import_empty: 'Your osu! profile has no favourites or most-played sets to import',
    osu_profile_need_login: 'Log in with osu! first',
    osu_profile_cat_favourites: 'Favourites', osu_profile_cat_mostplayed: 'Most played',
    ctools_btn_title: 'Generate categories from your account, plus a health check', ctools_title: 'Collection Tools',
    ctools_gen_hint: 'Generate categories from your osu! account (login required). Everything merges — nothing existing is overwritten.',
    ctools_gen_fav: 'Favourites', ctools_gen_mostplayed: 'Most played 50', ctools_gen_best: 'Top plays 100', ctools_gen_recent: 'Recently played', ctools_gen_mapper: 'Generate',
    ctools_mapper_ph: 'Mapper name or ID',
    ctools_cat_best: 'My top plays', ctools_cat_recent: 'Recently played', ctools_cat_mapper: 'Mapper: {name}',
    ctools_mapper_none: 'No ranked maps found for that mapper', ctools_dedupe_done: 'Removed {n} duplicate(s)',
    practice_hint: 'Build a practice collection from your own scores (login required). Push / Goal use the farm dataset (5.5★+); Accuracy / Similar use your own plays and work at any rank.',
    practice_gen_push: 'Push for pp', practice_gen_goal: 'Goal pool',
    practice_gen_lowacc: 'Accuracy grind', practice_gen_taste: 'More like your top plays', practice_gen_weak: 'Weak spot',
    practice_cat_push: '🎯 Push for pp', practice_cat_goal: '🎯 Goal {target}pp',
    practice_cat_lowacc: '🎯 Accuracy grind', practice_cat_taste: '🎯 Like your top plays', practice_cat_weak: '🎯 Weak spot: {dim}',
    practice_dim_len_short: 'short (<90s)', practice_dim_len_mid: 'mid length (90–150s)', practice_dim_len_long: 'long (>150s)',
    practice_dim_bpm_low: 'low BPM (<160)', practice_dim_bpm_mid: 'mid BPM (160–200)', practice_dim_bpm_high: 'high BPM (>200)',
    practice_dim_ar_low: 'low AR (<8.3)', practice_dim_ar_mid: 'mid AR (8.3–9.3)', practice_dim_ar_high: 'high AR (>9.3)',
    practice_dim_cs_low: 'low CS (<3.7)', practice_dim_cs_mid: 'mid CS (3.7–4.3)', practice_dim_cs_high: 'high CS (>4.3)',
    practice_dim_sr_jump: 'jump (aim-heavy)', practice_dim_sr_bal: 'aim/stream balanced', practice_dim_sr_stream: 'stream (speed-heavy)',
    practice_enrich_strain: 'Analysing your aim/stream lean… ({done}/{total})',
    practice_weak_none: 'Your top plays are evenly spread across length / BPM — no clear weak spot',
    practice_progress_title: 'Practice progress',
    practice_progress_loading: 'Loading practice progress…',
    practice_progress_dpp: 'total pp {d}',
    practice_progress_hits: '{n}/{total} now in your top 100',
    practice_precise_label: 'Accurate pp (slower)', practice_precise_pp: 'Computing pp… ({done}/{total})',
    practice_reading_top: 'Reading your top plays… ({done}/{total})',
    practice_reading_recent: 'Reading recent plays…',
    practice_scanning_farm: 'Scanning the farm pool… ({done}/{total})',
    practice_scanning_mapper: "Scanning a mapper's maps… ({done}/{total})",
    practice_need_more_plays: 'Too few top plays — this needs at least 10',
    practice_goal_need_target: 'Set a target total pp in the PP panel first',
    practice_goal_reached: "You've already hit that target",
    practice_low_coverage: "The farm dataset doesn't cover this difficulty / pp range well enough for a reliable practice collection yet — try again later",
    practice_acc_stable: 'Your top plays are all clean — nothing obvious to grind',
    practice_taste_thin: "Not enough matches — your top plays' mappers may be too spread out",
    ctools_health_hint: 'Scan the collection for duplicates, deleted maps, non-ranked sets, and difficulty-count changes.', ctools_health_scan: 'Scan collection',
    ctools_health_scanning: 'Scanning... {done}/{total}',
    ctools_health_dupes: 'Duplicate sets: {n}', ctools_health_dead: 'Removed from osu!: {n}', ctools_health_diffchanged: 'Difficulty count changed: {n}', ctools_health_nonranked: 'Not ranked (graveyard/pending/etc.): {n}', ctools_health_failed: 'Couldn\'t check (connection failed, scan again later): {n}',
    ctools_health_dedupe_btn: 'Remove duplicates', ctools_health_remove_btn: 'Remove', ctools_health_refresh_btn: 'Refresh', ctools_health_ok: 'Collection looks healthy ✓',
    osu_stat_global: 'Global Rank', osu_stat_accuracy: 'Accuracy', osu_stat_playcount: 'Play Count', osu_total_pp: 'Total PP (All Modes)',
    osu_recent_title: 'Recent Plays', osu_top_title: 'Top Plays',
    osu_plays_empty_recent: 'No plays in the last 24 hours', osu_plays_empty_best: 'No top-play data',
    pp_compare_title: 'Compare Two Players', pp_compare_placeholder_a: 'Player A: username or ID', pp_compare_placeholder_b: 'Player B: username or ID', pp_compare_btn: 'Compare', pp_compare_topplays_title: 'Top Play Comparison', pp_compare_topplays_empty: 'No scores in this mode',
    osu_id_ambiguous: 'This number is the ID of two different songs. Which one do you want?', osu_id_as_set: 'Beatmap set ID (the number after beatmapsets/)', osu_id_as_map: 'Difficulty ID',
    local_db_auto_note: 'Maps you download here are marked as downloaded automatically.', local_db_manual_btn: 'Pick osu!.db manually',
    osu_search_placeholder: 'Search by title or artist...', osu_search_empty: 'No matching beatmaps found',
    osu_sort_default: 'Default Order', osu_sort_rating_desc: 'Star Rating (High to Low)', osu_sort_rating_asc: 'Star Rating (Low to High)',
    osu_view_label: 'View', osu_view_cards: 'Cards', osu_view_shelf: '3D CD shelf', shelf_back: 'Put it back', shelf_details: 'Details', osu_group_label: 'Grouping', osu_group_none: 'No grouping', osu_group_artist: 'Group by artist', 
    start_title: 'Start by picking a few songs', start_desc: 'Tap the ＋ in the top-left corner of a trending song below to add your first one.', start_paste_hint: 'Already have a map link? Paste it into Add Beatmap to add it directly.', hero_browse_catalog: 'Browse the catalog', hero_browse_gallery: 'See others\' collections',
    hero_banner_change: 'Change banner', hero_banner_reset: 'Reset banner', hero_banner_position: 'Banner position', hero_banner_saved: 'New banner applied', hero_banner_reset_done: 'Banner reset to default', hero_banner_fail: 'Couldn\'t read that image, try another one', hero_banner_too_big: 'That image is too large (15 MB max)',
    recap_btn_title: 'Year in review', recap_title: '{year} in songs', recap_year_label: 'Year', recap_total_label: 'Songs collected this year', recap_vs_last: '{sign}{n}% vs the year before', recap_top_month: 'Busiest month', recap_top_day: 'Busiest day', recap_avg_stars: 'Average stars', recap_top_mode: 'Top mode', recap_top_artists: 'Most collected artists', recap_languages: 'Languages', recap_by_month: 'By month', recap_first_song: 'First song of the year', recap_latest_song: 'Last song of the year', recap_top_rated: 'Highest rated this year', recap_songs: '{n} songs', recap_other: 'Other', recap_download: 'Download card', recap_download_done: 'Year-in-review card downloaded', recap_download_fail: 'Couldn\'t create the card', recap_empty: 'Nothing was collected that year',
    fc_btn_title: 'Compare with a friend', fc_title: 'Compare with a friend', fc_hint: 'Enter a friend\'s osu! name, ID or gallery link. Only collections published to the gallery can be compared.', fc_placeholder: 'osu! name, ID or /c/ link', fc_compare: 'Compare', fc_not_found: 'No published collection found for that player', fc_load_fail: 'Couldn\'t load it, please try again later', fc_similarity: 'Similarity', fc_common: 'In common', fc_theirs_only: '{name} has, you don\'t', fc_mine_only: 'You have, {name} doesn\'t', fc_overlap_detail: '{a}% of your collection is in {name}\'s; {b}% of {name}\'s is in yours', fc_shared_artists: 'Artists you both love', fc_add_all: 'Add all ({n})', fc_add_all_confirm: 'Add these {n} songs to your collection?', fc_added: 'Added {n} songs to your collection', fc_add_one: 'Add to collection', fc_empty_list: 'No songs here', gallery_compare_btn: 'Compare with mine',
    osu_note_btn_title: 'Note & rating', osu_note_title: 'Note & rating', osu_note_rating_label: 'My rating', osu_note_star_label: '{n} stars', osu_note_placeholder: 'Why did you collect this one? Write anything…', osu_note_save: 'Save', osu_note_clear: 'Clear', osu_note_saved: 'Note and rating saved', osu_note_cleared: 'Note and rating cleared', osu_rating_filter_all: 'All ratings', osu_rating_filter_atleast: '★{n} and up', osu_rating_filter_rated: 'Rated', osu_rating_filter_unrated: 'Unrated', osu_rating_filter_noted: 'Has a note', osu_sort_my_rating: 'My rating (high to low)',
    osu_group_others: 'Other artists (1 song each)',
    pp_history_title: 'PP Growth', pp_history_empty: 'Not enough history yet — visit again later to build up the trend.',
    nav_my_collection: "My collection", col_stats: "Stats", gallery_publish_auto: 'Your collection is published and updates by itself when it changes (last {date})', gallery_publish_on: "Your collection is published · last updated {date}", gallery_publish_off: "Your collection isn't published yet; publish it so others can browse and import it", gallery_sort_label: "Sort", discord_bot_title: "Discord bot", recs_title: "Picks for your level", recs_loading: "Picking maps from best scores…", recs_none_plays: "No best scores in this mode yet; play a few maps and check back", recs_sub: "Best scores sit around {lo}–{hi}★: new maps in that range you haven't collected", recs_fit: "Right at your level", recs_warm: "Warm-up", recs_push: "A step up", recs_more: "New picks", recs_why_mapper: "You've played {n}'s maps", recs_why_genre: "Same genre as your best", recs_why_lang: "Same language as your best", recs_row_empty: "No uncollected maps found at this level", recs_sub3: "Your best scores sit around {lo}–{hi}★. Maps you have not collected yet, at three levels", drawer_open_osu: "Open on osu!", drawer_length: "length", drawer_diffs: "difficulties", drawer_add: "Add to collection", header_login: "Sign in", nav_changelog: "Changelog", changelog_page_hint: "What changed on this site with each release, newest first.", changelog_latest: "Latest", drawer_pick_diff: "Pick a difficulty", drawer_open_diff: "Open {n} on osu!", drawer_pp_title: "PP estimate", drawer_pp_note: "No mods · full combo", drawer_lb_title: "Global leaderboard", drawer_lb_more: "Show all {n}", drawer_lb_empty: "No leaderboard scores on this difficulty yet", sc_dialog: "Score details", sc_open: "View {n}’s score (#{r})", sc_strain: "Difficulty curve", sc_stats: "Map stats", sc_fc: "FC {n}pp", sc_ss: "{n}pp at SS", sc_score: "Score", sc_judgment: "Judgements", sc_download: "Save image", sc_played_at: "Played {d}", sc_lb_rank: "Leaderboard #{n}", sc_peak: "Peak", sc_pp_est: "est.", sc_pp_est_title: "This map gives no official PP (e.g. Loved); this is an estimate calculated with rosu-pp", drawer_download: "Download", inbox_added: "Added {n} maps from Discord to your collection", inbox_pending: "{n} maps from Discord are waiting to be added", inbox_add_btn: "Add them", bm_plays: "plays", bm_col_player: "Player", bm_col_date: "Date", bm_keys: "Keys", bm_max_combo: "Max combo", bm_objects: "Objects", bm_pass_rate: "Pass rate", bm_col_acc: "Acc", bm_my_best: "My best", dl_target_label: "Downloaded maps go to", dl_target_both: "Both", dl_hint_lazer: "Handed to osu!lazer: if lazer is open it imports them now; if not, they are sent when you open lazer (keep this app open).", dl_hint_both: "Saved to osu!stable's Songs and handed to osu!lazer (sent when you open lazer, if it's closed).", dcol_lazer_note: "osu!lazer's collections can only be imported into the site. To change them, use lazer itself: changing lazer's database from outside could break it.", bm_lb_global: "Global", bm_lb_mine: "My scores", bm_mine_title: "Scores in osu! on this computer (scores.db)", bm_mine_none: "No scores on this set on this computer yet", bm_mine_replay: "Watch replay", bm_mine_online: "Open this score on osu!", bm_mine_no_replay: "The replay file for this score is missing", cp_local: "{n} difficulties were worked out from the scores in osu! on this computer, no scan needed. Scores set on another computer count after a full recheck.", bm_my_none: "You haven't played this difficulty yet", bm_my_out: "Outside top 50", bm_my_gap: "{n} behind #1", col_clear: "Clear progress", cp_need_login: "Sign in with osu! to see how much of your collection you have passed, full-comboed or S-ranked.", cp_scan: "Start scan", cp_continue: "Update", cp_stop: "Stop", cp_scanning: "Scanning {n} / {t}", cp_stale: "{n} difficulties to check or refresh", cp_up_to_date: "Up to date", cp_last: "last scan {d}", cp_passed: "Passed", cp_s: "S or better", cp_total: "Whole collection", cp_sets: "{n} sets", play_status_unplayed: "Not played", cp_diffs: "{n} difficulties", cp_categories: "Categories", cp_basis: "Each difficulty counts on its own; {n} / {t} difficulties checked. Results are kept in this browser.", cp_synced: "Recent plays synced {d}", cp_sync_gap: "It's been over a day since the last sync. osu! only lists the last 24 hours of plays, so scores from that gap outside your top 100 may be missing; use Full recheck.", cp_full: "Full recheck", cp_full_title: "Check every difficulty again (a few minutes for a big collection)", sr_title: "Skill radar", sr_sub: "From the {n} best scores: rosu-pp breaks each map (with its mods) into skills, and higher-ranked scores count more. Each number is a 0–100 score you can compare between players, but it is an estimate.", sr_sub_peer: "From the {n} best scores: rosu-pp breaks each map (with its mods) into skills, and each map counts mostly toward the skills it tests. Each number is the share of players at about your pp (~{pp}pp) you beat on that skill, so it shows your strengths and weaknesses. It is an estimate.", sr_loading: "Analysing best scores…", sr_aim: "Aim", sr_speed: "Speed", sr_acc: "Accuracy", sr_read: "Reading", sr_stamina: "Stamina", sr_bpm: "BPM", sr_stars: "Stars", sr_density: "Density", sr_od: "OD", sr_avg_stars: "avg {n}★", sr_ceil: "Peak", sr_plays_n: "{n} plays", sr_few: "provisional", sr_top3: "Plays that show it most", sr_hist: "How this skill grew (by the dates of the best scores)", sr_hist_none: "Too few plays to draw a trend", sr_hist_track: "From the best scores osu!track recorded over time, including ones since pushed out of the top 50", sr_hist_top: "From today's top 50 only (osu!track has no record of this player)", sr_hist_loading: "Reading past scores… {n}/{t}", sr_hist_scores: "Matching scores with osu!… {n}/{t}", sr_hist_exact: "{n}/{t} with osu!'s real judgements, the rest estimated from the grade", sr_card_foot: "From the best {n} scores, each map read by rosu-pp; the white line is the peak (mean of the 3 strongest plays)", sr_vs_lead: "skills ahead", sr_card_noplays: "This player has no top plays", sr_card_nouser: "Player not found", sr_ln: "LN", sr_h_ln: "LN difficulty: Sunny's star rating (reads LN bodies and releases) × share of long notes", sr_ln_kinds: "Kinds of LN", sr_ln_hybrid: "Hybrid LN", sr_h_ln_hybrid: "Rice and LNs mixed: tapping while other columns hold", sr_ln_jack: "Jack / technical LN", sr_h_ln_jack: "Hold lengths vary a lot; columns pressed and released again and again", sr_ln_inverse: "Inverse / LN walls", sr_h_ln_inverse: "Holds almost everywhere: columns held most of the time", sr_ln_speed: "Speed / density LN", sr_h_ln_speed: "Many short LNs a second", sr_ln_release: "Releases", sr_h_ln_release: "How hard the releases are to time (Sunny's release factor)", sr_ln_note: "LNs follow sunnyxxy's Star Rating Rebirth paper (it reads LN bodies and releases); the four kinds are this site's, from how each map uses long notes.", sr_title_fmt: "{style} {skill} player", sr_tier_1: "Newcomer", sr_tier_2: "Beginner", sr_tier_3: "Rising", sr_tier_4: "Skilled", sr_tier_5: "Advanced", sr_tier_6: "Expert", sr_tier_7: "Master", sr_tier_8: "Legend", sr_style_nm: "no-mod", sr_style_dt: "DT-loving", sr_style_hr: "HR-loving", sr_style_hd: "HD-loving", sr_style_mods: "mod-loving", sr_style_mix: "versatile", sr_practice: "Practise a weakness", sr_practice_go: "Find maps", sr_practice_busy: "Searching…", sr_practice_hint: "Pick a skill: maps at {lo}–{hi}★ (a little below your best scores, for practice) that are mostly that skill.", sr_practice_none: "No fitting maps at this level; try another skill", sr_stream: "Stream", sr_jumpstream: "Jumpstream", sr_handstream: "Handstream", sr_jackspeed: "JackSpeed", sr_chordjack: "Chordjack", sr_technical: "Technical", sr_chordstream: "Chordstream", sr_bracketing: "Bracketing", sr_overall: "MinaCalc overall", sr_mina_note: "Mania is rated with Etterna's MinaCalc (the same as mania-tracker), from the {n} scores on {k}K; the LN axis follows Sunny's Star Rating Rebirth.", sr_h_stream: "Streams of single notes", sr_h_jumpstream: "Streams with two-note chords", sr_h_handstream: "Streams with chords of three or more", sr_h_jackspeed: "Fast repeats on one column", sr_h_chordjack: "Chords repeating on the same columns", sr_h_technical: "Complex, irregular patterns", sr_h_chordstream: "Streams made of chords", sr_h_bracketing: "One hand pressing two neighbouring columns", sr_jump: "Jump", sr_slider: "Slider", sr_burst: "Burst", sr_precision: "Precision", sr_colour: "Colour", sr_rhythm: "Rhythm", sr_length: "Length", sr_move: "Movement", sr_hyper: "Hyperdash", sr_dash: "Dash", sr_pace: "Pace", sr_strong: "Strong:", sr_weak: "Weak:", sr_more: "Detailed analysis", sr_w_label: "How the radar counts plays", sr_w_all: "Overall", sr_w_recent: "Recent", sr_w_all_hint: "All of the top 100 plays, the best counting most", sr_w_recent_hint: "The same top 100, newer plays counting more (a year-old play counts half)", sr_rep: "Top example", sr_mods: "Mods in the best scores", sr_nm: "No mod", sr_h_jump: "Aiming jumps (sliders left out)", sr_h_slider: "Aiming hard sliders", sr_h_burst: "Short bursts of fast tapping", sr_h_stamina: "Keeping up fast, dense tapping for long", sr_h_read: "High AR, HD/FL, hard-to-read patterns", sr_h_precision: "Small circles or catcher (high CS)", sr_h_acc: "Accuracy and OD (how strict the timing is)", sr_h_colour: "How complex the don/kat colour changes are", sr_h_rhythm: "Irregular rhythm changes", sr_h_length: "Song length and combo", sr_h_move: "Overall movement difficulty (stars)", sr_h_hyper: "Share caught with a hyperdash", sr_h_dash: "Share that needs a dash", sr_h_pace: "Moves per second", sr_h_stars: "Star rating", sr_h_density: "Notes per second", sr_h_od: "How strict the timing is", sr_h_bpm: "BPM with DT/HT", bm_lb_you: "You", bm_lb_mutual: "Mutual", bm_lb_mutual_n: "{n} mutual", bm_lb_mutual_login: "Sign in again to mark mutual friends", home_intro_title: "A collection and stats toolbox for osu! players", home_intro_sub: "Organise your collection, look up PP and a skill radar, find maps and tournament mappools: all in the browser. Sign in with osu! to bring your own data in.", home_intro_collect: "Organise my collection", home_intro_pp: "PP & skill radar", home_intro_maps: "Maps & mappools", lookup_intro_title: "Enter an osu! name or ID to see:", lookup_intro_f1: "PP in all four modes, and how it has grown", lookup_intro_f2: "Skill radar: each mode split into skills (jump, burst, stamina, reading…) with an example map for each", lookup_intro_f3: "Best and recent scores, score cards, PP if FC'd", lookup_intro_f4: "Head to head: two players' PP, skills and top plays side by side", lookup_intro_try: "Try:", lookup_intro_compare: "Head-to-head example", catalog_smart_hint: "When ticked, newly ranked maps that match are added to this category automatically", howto_search_placeholder: "Search, e.g. PP, export", howto_search_empty: "Nothing matches", footer_support_title: "If you enjoy the site, you can buy me a coffee on Ko-fi", footer_rss: "Gallery RSS", footer_rss_title: "Follow new collections in the gallery with an RSS reader", skins_replay_hint: "These skins also work in the replay player and Discord’s “🎬 Record a video”: pick one in the player’s “Skin · settings” menu.", trending_prev: "Previous", trending_next: "Next", feedback_recent_title: "Recent site updates", skins_step1: "In osu! (stable) options → Skin, press “Export as .osk”, or use an .osk you downloaded", skins_step2: "Add it with “Choose .osk file” above (it stays in this browser)", skins_step3: "Pick it in the replay player’s “Skin · settings”; Discord videos use it too", ssc_step1: "Take an in-game screenshot with the skin", ssc_step2: "Press “Share My Skin Screenshot” and give the skin’s name", ssc_step3: "Add a download link or the .osk so others can use it", feedback_status_open: "New", feedback_status_discussing: "Discussing", feedback_status_done: "Done", feedback_status_declined: "Not adopted", feedback_owner: "Site owner", feedback_visitor: "Visitor", feedback_you: "You", feedback_mine_title: "My suggestions", feedback_reply_placeholder: "Write back…", feedback_reply_send: "Reply", feedback_too_many: "Too many suggestions this hour; try again later", feedback_fail: "Couldn’t send; please try again later", feedback_notif_title: "The site owner replied to your suggestion", sync_off: "Sign in with osu! to sync your collection to the cloud", sync_ok: "Synced to the cloud · {t}", sync_busy: "Syncing…", sync_pending: "Changes will sync in a moment", sync_full: "This device's space for the site is full, so the cloud collection can't be saved here", sync_error: "Sync failed; press ↻ to try again", sync_relogin: "Your sign-in expired; sign in with osu! again to keep syncing", sync_now: "Sync now", sync_fail: "Couldn't sync the collection; it will try again", sync_done: "Collection synced", sync_choice_title: "Your collection is already in the cloud", sync_choice_body: "The cloud has {cloud} sets and this device has {here}. What should happen? (Folders, favourites and notes too.)", sync_choice_merge: "Merge both (recommended: nothing is lost)", sync_choice_cloud: "Use the cloud’s ({n} sets), replacing this device’s", sync_choice_here: "Use this device’s ({n} sets), replacing the cloud’s", bm_patterns: "Patterns", bm_ptn_timeline: "Through the song", ptn_stream: "Stream", ptn_jumpstream: "Jumpstream", ptn_handstream: "Handstream", ptn_jack: "Jack", ptn_chordjack: "Chordjack", ptn_chord: "Chord", ptn_ln: "Long notes", ptn_single: "Single notes", ptn_burst: "Bursts 1/6+", ptn_alt: "Colour changes", ptn_mono: "Same colour", ptn_roll: "Rolls & spinners", ptn_slow: "1/2 or slower", ssc_gen_make: "Make screenshots", ssc_gen_all: "All modes", ssc_gen_modes_hint: "Made for the modes ticked on the right; change them first if you like", ssc_gen_detected: "The skin has its own {modes} elements, so those are ticked; change the modes if needed, then press “Make screenshots”.", ssc_gen_default_look: "{modes}: the skin has no elements of its own there, so it shows osu!’s default look.", ssc_gen_btn: "🎨 Make screenshots from the .osk", ssc_gen_hint: "Pick your .osk and the site draws gameplay in each mode over demo replays (the file isn't uploaded)", ssc_gen_working: "Drawing {n} / {t}…", ssc_gen_done: "Made: {modes}.", ssc_gen_skipped: "Skipped {modes}: the skin has no elements of its own for it.", ssc_gen_none: "The skin has no elements of its own for any mode, so nothing could be drawn", ssc_gen_fail: "Couldn't read that .osk; check the file", join_title: "Join our server", join_hint: "Tell us who you are so the site owner can give you the right roles (country, modes…).", join_discord: "Discord username", join_osu: "osu! name or profile link", join_country: "Country / region", join_send: "Send and join", join_need_discord: "Enter your Discord username (e.g. hanabi_rn)", join_osu_not_found: "No osu! player by that name or link", join_sent: "Sent! Opening the invite…",ssc_more_osuck: "More skins on osuck", nav_servers: "Discord servers", nav_event: "Server event", nav_event_section: "Event", nav_event_open: "Sign-up open", home_event_title: "osu! server event · Season {n}", home_event_free: "Free to join", home_event_sub: "osu!, Taiko, Catch and Mania each ranked on their own · groups by rank · {rounds} rounds of {days} days · no Discord needed", home_event_cd: "{d}d {h}h {m}m", home_event_ends: "Sign-up closes ({date})", home_event_join: "Sign up now", home_event_info: "How it works", home_event_hide: "Hide", servers_title: "Discord servers", servers_hint: "Discord communities for osu! players. Submit your own server too: once the site owner approves it, it shows up here.", servers_featured_tag: "Hanabi’s own server", servers_bot_note: "The Discord bot is still being tested and only runs in this server for now; join to try it first!", servers_join: "Join", servers_online: "{n} online", servers_members: "{n} members", servers_submit: "Submit my server", servers_invite_ph: "Discord invite link (discord.gg/…, one that never expires)", servers_check: "Check", servers_invite_expires: "This invite expires; use one that never does", servers_desc_ph: "Describe the server (10–500 characters)", servers_tags_label: "Tags (up to 5)", servers_lang_label: "Main language", servers_send: "Send for review", servers_sent: "Sent! It will be listed once the site owner approves it", servers_need_login: "Sign in with osu! to submit a server", servers_empty: "No other servers yet: be the first to submit one!", servers_mine: "My submissions", servers_pending: "In review", servers_approved: "Listed", servers_rejected: "Not approved", servers_review: "To review ({n})", servers_approve: "Approve", servers_reject: "Reject", servers_reject_note: "Why not (the submitter sees this; may be empty)", servers_remove: "Remove", servers_remove_confirm: "Remove this server from the list?", servers_all_tags: "All", discord_bot_desc: "The Discord bot is still being tested and only runs in our server for now: PP and recent scores, score cards, replay videos, collections and mappools. Join to try it first!", discord_bot_invite: "Join our server", ssc_share_skin: "Share a skin", ssc_publish: "Publish", ssc_sort_downloads: "⬇ Most downloaded", ssc_images_label: "Screenshots (up to 12; the first is the cover)", ssc_images_add: "Add screenshots", ssc_images_max: "Up to {n} screenshots", ssc_cover: "Cover", ssc_version_placeholder: "Version (optional, e.g. v1.2)", ssc_modes_label: "Modes it covers", ssc_aspect_label: "Aspect ratio", ssc_aspect_any: "Any", ssc_desc_placeholder: "Description (optional)", ssc_links_label: "Download links (Google Drive, MEGA, MediaFire…; up to 5)", ssc_link_add: "Add another link", ssc_link_other: "Download link", ssc_osk_optional: "Or attach the .osk (up to 2.5 MB)", ssc_download_title: "Download", ssc_uploaded_by: "Shared by {name}", ssc_uploading_n: "Uploading screenshot {n} / {t}…", feedback_push_on: "🔔 Notify me of replies", feedback_push_off: "🔕 Stop reply notifications", feedback_push_done: "On: you'll be notified when the site owner replies, even with the site closed", feedback_push_fail: "Couldn't turn notifications on (blocked or not supported by this browser)", feedback_filter_active: "New and discussing", feedback_admin_title: "Visitors’ suggestions", feedback_answer_placeholder: "Reply to the visitor (“Done” adds a note to reload the page)", feedback_answer_reply: "Reply (discussing)", feedback_answer_done: "Done, tell them", feedback_answer_declined: "Not adopted, explain", feedback_admin_empty: "No suggestions here", feedback_tab_send: "Send a suggestion", feedback_tab_admin: "Manage", nav_replay_section: "Replays", nav_replay: "Replay player", nav_home: "Home", nav_explore: "Explore", nav_player: "Players", nav_community: "Community", nav_pools: "Mappools", nav_pools_wc: "World Cup", nav_pools_community: "Community", nav_my_skins: "My skins", home_see_all: "All", home_tournaments: "Latest tournaments", home_news: "osu! news", home_featured: "Today's pick", home_hello: "Welcome back, {name}", home_hello_guest: "Welcome to Hanabi", home_summary: "{n} maps · {c} categories", home_summary_empty: "No maps yet: find a few, or sign in with osu! to bring yours in", home_pp_total: "{pp}pp across all modes", home_pp_week: "{d}pp this week", home_continue: "Keep organising", home_start: "Start a collection", home_new_for_cat: "New ranked maps for \"{label}\"", home_new_sub: "Matched against your smart category; press + to add one", back_to_top: 'Back to top', close_label: 'Close', pp_calc_diff_label: 'Difficulty', file_pick_btn: 'Choose file', file_pick_image: 'Choose image', file_pick_osk: 'Choose .osk file', file_pick_db: 'Choose .db file', file_pick_none: 'No file chosen', file_pick_many: '{n} files chosen', star_min_label: 'Minimum stars', col_tools: 'Tools', col_panel_mode: 'Mode', col_panel_cats: 'Categories', col_panel_filters: 'Filters', list_count: '{n} sets', diff_spread_title: 'Difficulty spread', osu_stats_total: 'Total Collected', osu_stats_avg_rating: 'Avg Rating', osu_stats_max_rating: 'Max Rating', nav_mp: "Match analysis", mp_title: "Match analysis", mp_hint: "Paste an osu! multiplayer (MP) link or ID to see every map’s scores and winner, and how each player did.", mp_input_ph: "osu.ppy.sh/community/matches/… or an MP ID", mp_go: "Analyse", mp_bad_input: "Paste an MP link or a numeric ID", mp_not_found: "Match not found (too old, deleted, or a wrong ID)", mp_fail: "Couldn't load it; try again later", mp_no_maps: "No map has been finished in this match yet", mp_red: "Red", mp_blue: "Blue", mp_ffa: "Free for all · {n} players", mp_live: "Live", mp_maps_played: "{n} maps played", mp_maps: "Maps", mp_map: "Map", mp_winner: "Winner", mp_top: "Top score", mp_score: "Score", mp_players: "Players", mp_cost_parts: "performance {perf} × taking part {part} × mods {mods} + TB {tb}", mp_warm: "Warm-ups", mp_warm_help: "Leave the warm-up maps at the start out of the numbers", mp_warm_tag: "warm-up", mp_warm_left: "first {n} left out as warm-ups", mp_share: "Team share", mp_share_help: "This player's share of the team's total score", mp_tab_players: "Players", mp_tab_pools: "Pools", mp_tab_z: "Per map", mp_tab_lead: "Score lead", mp_pools_help: "Each pool's average: score ÷ the map's average. 1.00 is average; pink above it, blue below.", mp_z_help: "z: how many standard deviations above (+) or below (−) the map's average.", mp_lead: "Score lead", mp_lead_end: "{side} ahead by {n} at the end", mp_lead_help: "Bars are each map's margin, the white line the running lead; above the middle red leads, below it blue.", mp_player: "Player", mp_maps_short: "Maps", mp_avg_score: "Avg score", mp_avg_acc: "Avg acc", mp_cost: "Match cost", mp_cost_note: "higher is better · Bathbot's formula", mp_cost_help: "Bathbot's formula: each map's score ÷ that map's average, averaged, + 0.5; times a bonus for taking part (×1.5 for playing every map, less for fewer) and for mods (+2% per mod combination past two); a good tiebreaker adds up to 0.5. The highest is the MVP.", howto_video_tab: "Video guide", howto_video_en_only: "The videos are in English", howto_video_steps: "Steps", howto_video_fail: "Couldn't load the videos; try again later",
    featured_beatmap_label: 'Featured Today',
    osu_export: 'Download your collection as a JSON backup', osu_import: 'Restore a collection from a JSON backup\nPick a .json you downloaded earlier with Export — adds its maps and categories',
    osu_export_done: 'Collection exported!', osu_import_done: 'Collection imported!', osu_import_fail: 'Import failed. Please check the file format.',
    osu_import_fail_json: 'Import failed: this file is not valid JSON.', osu_import_fail_format: 'Import failed: the file is missing collection data (the "collection" field).',

    osu_download_btn_title: 'Direct download (no-login mirror)',
    mplist_mp_hint: 'Copy this map as an !mp map line for a multiplayer lobby', mplist_mp_copied: 'Copied — paste it in your lobby',
    mini_player_playpause: 'Play/Pause', mini_player_loop: 'Loop', mini_player_close: 'Close player',
    batch_dl_btn: 'Batch-download this list\'s files', batch_dl_empty: 'This list is empty — nothing to download',
    batch_dl_confirm: 'Download all {n} beatmapsets in this list? This triggers {n} browser downloads one after another — it\'ll take a while, so keep this tab open',
    batch_dl_progress: 'Downloading... {done}/{total}',
    batch_dl_pause_btn: 'Pause download', batch_dl_resume_btn: 'Resume download', batch_dl_paused: 'Paused, {done}/{total}',
    batch_dl_done: 'Done! {done} files saved to your Downloads folder',
    batch_dl_done_errors: 'Done: {done} files, {failed} failed (maybe removed from osu! or a connection issue)',
    batch_dl_hint: 'Downloading several files usually makes the browser show a "allow this site to download multiple files" prompt — click Allow, or every file after the first gets blocked.', batch_dl_missing_btn: 'Download the {n} sets you don’t have yet', batch_dl_missing_none: 'Your osu! already has every set in this list', batch_dl_missing_confirm: 'Download the {n} sets your osu! doesn’t have yet? ({skipped} already in your osu!.db are skipped.) They download one after another, so keep this tab open', batch_dl_missing_done: 'Done! {done} files downloaded. Double-click each .osz or drag it into osu! to import, then pick your osu!.db again to refresh the downloaded marks',
    pp_calc_btn_title: 'PP Calculator & Strain Graph', pp_calc_mods_label: 'Mods', pp_calc_acc_label: 'Accuracy', pp_calc_run: 'Calculate',
    pp_calc_calculating: 'Calculating...', pp_calc_error: 'Calculation failed, please try again later', pp_calc_stars_label: 'Stars',
    pp_calc_strain_title: 'Difficulty Curve', pp_calc_strain_unsupported: 'No strain data available for this beatmap', pp_calc_acc_invalid: 'Enter an accuracy between 0 and 100',
    pp_calc_radar_title: 'Difficulty Radar (with Mods)',
    pp_calc_hint: 'Pick a difficulty, toggle mods, enter an accuracy, then hit "Calculate" to recompute stars and PP, plus see this map\'s difficulty curve below.',
    pp_calc_combo_label: 'Combo', pp_calc_combo_placeholder: 'Full combo', pp_calc_miss_label: 'Misses',
    pp_calc_combo_invalid: 'Please enter a valid combo / miss count', pp_calc_combo_full: 'Full combo ({max}x)', pp_calc_combo_misses: ' · {n} miss(es)',

    osu_share_link_btn: 'Copy a shareable link to your collection', osu_share_link_done: 'Link copied! Share it with friends — opening it lets them import with one click.',
    osu_share_link_fail: 'Failed to generate share link', osu_share_link_empty: 'Your collection is empty — add some beatmaps first',
    osu_share_link_import_confirm: "This link contains {n} beatmap(s). Import them into your collection? (Won't overwrite anything — only adds ones you don't already have.)",
    osu_share_link_imported: 'Imported {n} new beatmap(s)!', osu_share_link_import_fail: 'Failed to import from link — it may be corrupted',
    stats_card_btn: 'Generate Stats Card', stats_card_done: 'Stats card downloaded!', stats_card_fail: 'Failed to generate stats card',
    collection_card_btn: 'Download a PNG preview card of your collection', collection_card_title: 'My osu! Collection', collection_card_done: 'Collection card downloaded!', collection_card_fail: 'Failed to generate collection card',

    nav_public_collections: 'Gallery', gallery_page_title: 'Player Collection Gallery',
    publish_btn: 'Publish My Collection', publish_update_btn: 'Update My Published Collection', publish_login_required: 'Log in with osu! first to publish your collection',
    publish_relogin_prompt: 'Your osu! login has expired (it needs re-verifying every 30 days). Log in again now?',
    publish_confirm: 'Publish your collection ({n} beatmaps) publicly? You can republish or unpublish anytime',
    publish_done: 'Your collection has been published!', publish_fail: 'Failed to publish, please try again later', publish_too_large: 'Your collection is too large to publish. Trim some maps or split it up.',
    unpublish_btn: 'Unpublish', unpublish_confirm: 'Remove your collection from the gallery?', unpublish_done: 'Unpublished',
    gallery_loading: 'Loading gallery...', gallery_load_fail: 'Failed to load the gallery, please try again later',
    gallery_empty: 'No one has published a collection yet — be the first!', gallery_new_badge: 'NEW',
    gallery_sort_recent: 'Recently published', gallery_sort_sets: 'Most beatmaps', gallery_sort_rating: 'Highest star rating',
    gallery_import_confirm: "This is {name}'s collection with {n} beatmaps. Import into your collection? (Won't overwrite existing entries, only adds ones you don't have)",
    gallery_download_btn_title: 'Import this collection', gallery_share_btn: 'Share link', gallery_share_copied: 'Share link copied!', gallery_view_btn_title: 'View beatmap list',
    gallery_scores_btn: 'Overlay my scores', gallery_scores_checking: 'Checking {done}/{total}', gallery_scores_summary: 'You have {have}/{total}',
    gallery_scores_truncated: '(first {n} of {all})', gallery_embed_btn: 'Copy embed code', gallery_embed_copied: 'Embed code copied!',
    gallery_comments_title: 'Comments', gallery_comments_loading: 'Loading comments...', gallery_comments_load_fail: 'Failed to load comments',
    gallery_comments_empty: 'No comments yet — be the first!', gallery_comments_placeholder: 'Write a comment...',
    gallery_comments_send: 'Send', gallery_comments_send_fail: 'Failed to post comment, please try again later',
    gallery_search_placeholder: 'Search by player name or tag...', gallery_sort_likes: '❤ Most liked',
    gallery_liked_only: 'Liked by me only', gallery_like_btn_title: 'Like',
    gallery_like_login_required: 'Log in with osu! to like collections', gallery_like_fail: 'Failed to like, please try again later',
    gallery_no_results: 'No collections match your search — try a different keyword or tag', gallery_tag_filter_clear_title: 'Clear tag filter',

    nav_farm_maps: 'Farm Maps', farm_page_title: 'Farm Maps',
    farm_hint: 'Filter the ranked map pool by PP / star rating / BPM / mods. PP is computed by this site itself (not estimated, assuming an SS play) — the dataset is still growing and may not cover every ranked map yet.',
    farm_search_placeholder: 'Search title or artist...',
    farm_sort_pp_desc: 'PP: high to low', farm_sort_pp_asc: 'PP: low to high',
    farm_sort_star_desc: 'Stars: high to low', farm_sort_star_asc: 'Stars: low to high',
    farm_sort_bpm_desc: 'BPM: high to low', farm_sort_length_desc: 'Length: long to short', farm_sort_new_desc: 'Newest added',
    farm_filter_length: 'sec', farm_add_btn_title: 'Add to collection', farm_in_collection: 'Already in your collection',
    farm_load_fail: 'Failed to load Farm Maps, try again later', farm_empty: 'No maps match these filters — try loosening them',
    farm_coverage_pending: 'The dataset is still being built, check back soon',
    farm_coverage: '{n} maps indexed · last updated {t} (dataset still growing, not yet covering every ranked map)',
    farm_only_toggle: '🔥 Farm maps only',
    farm_only_toggle_title: 'Farm call from the Top 50 board by share of easy/pp-cheese clears — DT for osu!/taiko, DT & HR for catch, DT & non-SS full combos for mania; the bar loosens as star rating rises (needs ≥ 500 plays)',
    farm_coverage_farm: '({n} classified as farm maps out of {c} scored so far)',

    cdn_lib_fail: 'A required component failed to load — check your connection and retry',
    nav_catalog: "Find maps", explore_catalog_d: 'Browse the whole ranked catalog by artist / language / genre — one click to a collection',
    catalog_page_title: 'Catalog',
    catalog_hint: 'Browse the ranked and loved catalog by artist / language / genre / source / feat. Pick one facet and turn it into a collection category in one click. The index is built by this site\'s background crawler and does not cover every ranked map yet.',
    catalog_search_placeholder: 'Search title / artist / source...',
    catalog_sort_ranked_desc: 'Ranked date: newest', catalog_sort_ranked_asc: 'Ranked date: oldest',
    catalog_sort_title_asc: 'Title A→Z', catalog_sort_artist_asc: 'Artist A→Z',
    catalog_mode_all: 'All modes',
    catalog_status_all: 'All statuses', catalog_status_ranked: 'Ranked', catalog_status_loved: 'Loved', catalog_nsfw_toggle: 'Include 18+',
    catalog_coverage: '{n} beatmapsets indexed · last updated {t} · {m} match the current filter (dataset still growing, not yet every ranked map)',
    catalog_coverage_pending: 'The dataset is still being prepared — check back soon',
    catalog_empty: 'No beatmapsets match — try a different filter',
    catalog_load_fail: 'Failed to load the catalog, try again later',
    catalog_combo_no_match: 'No matching results', catalog_combo_more_hint: '{n} more results — keep typing to narrow it down',
    catalog_create_collection_btn: '➕ Make a collection from this facet',
    catalog_star_filter_label: 'Difficulty filter', catalog_smart_toggle: 'Make it a dynamic category', smart_cat_badge: 'Dynamic', smart_cat_last_sync: 'Last synced {d}', smart_cat_refresh_btn: 'Pull in newly ranked maps', smart_cat_detach: 'Make static', smart_cat_detach_confirm: 'Stop keeping this category in sync? (collected maps stay)', smart_cat_no_new: 'No new matching maps', smart_cat_synced: 'Added {n} new maps',
    catalog_create_collection_hint: 'Pick one artist / language / genre / source first to build a matching collection category',
    catalog_create_collection_confirm: 'Add the {n} beatmapsets of "{name}" to your collection and create a category with that name?',
    catalog_create_collection_done: 'Added "{name}" to your collection: {n} new beatmapsets, {cat} categories',
    catalog_completion_have: '"{name}" — you\'ve collected {have} / {total}',
    catalog_completion_meta_note: 'Source / genre / language are judged from your collection\'s metadata, which may undercount until it finishes filling in',
    catalog_complete_btn: '➕ Fill the gap ({n} left)',
    catalog_complete_done: 'All collected ✓',
    catalog_meta_backfill_btn: 'Fill in {n}',

    nav_mappools: 'World Cup Pools',
    nav_cmpool: 'Community mappools',
    nav_games: 'Mini-games',
    games_back: 'Back',
    games_daily_prompt: '{n} tries left',
    games_quiz_title: 'Genre Rush',
    games_quiz_blurb: 'A map appears, tap its genre. 60 seconds, score as many as you can.',
    games_quiz_prompt: 'Which genre is this?',
    games_quiz_time: '{n}s',
    games_quiz_score: '{n} correct',
    games_quiz_over: 'Time! {n} correct.',
    games_quiz_best: 'Best {n}',
    games_quiz_again: 'Play again',
    games_quiz_correct_was: 'It was {name}',
    games_quiz_no_data: 'Not enough map data yet, try later.',
    games_page_title: 'Mini-games',
    games_hint: 'Small games built on the site’s own catalog and Farm data. Maps you like can be added to your collection — it always asks first.',
    games_daily_title: 'Daily Guess',
    games_daily_blurb: 'One ranked set a day — name it from a blurry cover, with a hint per wrong guess.',
    games_hilo_title: 'Higher or Lower',
    games_hilo_blurb: 'Two Farm maps — pick which one scores higher. Endless, streak-based.',
    games_daily_not_ready: 'Today’s puzzle isn’t ready yet, try again in a minute.',
    games_daily_input_ph: 'Song or map title…',
    games_daily_guess_btn: 'Guess',
    games_daily_win: 'Got it in {n}!',
    games_daily_lose: 'Out of guesses.',
    games_daily_share: 'Copy result',
    games_daily_copied: 'Result copied to clipboard',
    games_daily_streak: '{n}-day streak',
    games_daily_clip: 'Play {s}s',
    games_hint_genre: 'Genre',
    games_hint_lang: 'Language',
    games_hint_year: 'Ranked',
    games_hint_sr: 'Star rating',
    games_hint_mapper: 'Mapper',
    games_hilo_ask: 'Higher {stat}?',
    games_hilo_higher: 'Higher',
    games_hilo_lower: 'Lower',
    games_hilo_next: 'Next',
    games_hilo_again: 'Play again',
    games_hilo_over: 'Streak ended at {n}.',
    games_hilo_best: 'Best {n}',
    games_hilo_streak: 'Streak {n}',
    games_hilo_no_data: 'Not enough map data yet, try later.',
    games_stat_sr: 'star rating',
    games_stat_bpm: 'BPM',
    games_stat_len: 'length',
    games_stat_pp: 'farm PP',
    games_stat_plays: 'play count',
    games_save_btn: 'Add to collection',
    games_save_confirm: 'Add this beatmapset to your collection?',
    games_board_title: 'Leaderboard',
    games_board_empty: 'No scores yet — be the first!',
    games_board_login: 'Log in and your scores go on the board',
    games_save_category: 'From mini-games',
    games_save_done: 'Added {n} set(s) to your collection',
    mappools_page_title: 'World Cup Mappools',
    mappools_hint: 'Official mappools from every osu! World Cup (OWC / TWC / MWC 4K & 7K / CWC), pulled from the osu! wiki. Pick an edition, then turn a whole event — or a single round — into a collection category in one click.',
    cmpool_page_title: 'Community Mappools',
    cmpool_hint: 'Community-filled tournament mappools — pick a tournament you played, add rounds and mod brackets, drop in beatmap ids and the site pulls the metadata. Sign in to edit.',
    cmpool_pick_from_list: 'Pick a tournament from the list…',
    cmpool_source_label: 'Source', cmpool_mode_label: 'Mode', cmpool_mode_all: 'All modes',
    cmpool_source_wybin: 'wyBin', cmpool_source_forum: 'Forum', cmpool_source_custom: 'Custom',
    cmpool_importing: 'Importing the pool from wyBin…',
    cmpool_imported_n: 'Imported {n} maps from wyBin',
    cmpool_import_none: 'wyBin has no pool data for this tournament — fill it in by hand',
    cmpool_search_ph: 'Search existing tournament pools…',
    cmpool_new_btn: '＋ New / join a tournament',
    cmpool_create_name_ph: 'Tournament name (pick from the list, or type your own)',
    cmpool_create_go: 'Create',
    cmpool_create_cancel: 'Cancel',
    cmpool_need_name: 'Enter a tournament name',
    cmpool_empty: 'No tournament pools yet — be the first to start one.',
    cmpool_no_match: 'No pool matches that search.',
    cmpool_row_meta: '{r} rounds · {n} maps', cmpool_card_rounds: '{n} rounds', cmpool_card_maps: '{n} maps',
    cmpool_back: 'All tournaments',
    cmpool_contributors: '{n} contributors',
    cmpool_open_tournament: 'Tournament page',
    cmpool_delete_pool: 'Delete pool',
    cmpool_reset_wybin: 'Re-sync from wyBin', cmpool_reset_wybin_hint: 'Re-import from wyBin and let the crawler maintain this pool again', cmpool_reset_wybin_confirm: 'Re-import this pool from wyBin? Any manual edits to it are discarded and the crawler takes over again.',
    cmpool_delete_confirm: 'Delete this whole tournament pool? This cannot be undone.',
    cmpool_login_to_fill: 'Sign in to add rounds and maps.',
    cmpool_add_round: 'Add round:',
    cmpool_custom_round_ph: 'custom round…',
    cmpool_add_bracket: 'Add mod:',
    cmpool_custom_bracket_ph: 'custom mod…',
    cmpool_add_map_ph: 'Paste a beatmap difficulty link or id',
    cmpool_bulk_hint: 'Paste many beatmap links or ids at once',
    cmpool_bulk_ph: 'Paste beatmap difficulty links or ids — one per line. Prefixes like "NM1:" are fine.',
    cmpool_bulk_add: 'Add all',
    cmpool_bulk_working: 'Working…',
    cmpool_bulk_added: '{n} added',
    cmpool_bulk_dupes: '{n} already here',
    cmpool_bulk_unresolved: '{n} not recognised',
    cmpool_bulk_overflow: '{n} over the limit',
    cmpool_remove_map: 'Remove this map',
    cmpool_remove_bracket: 'Remove this mod bracket',
    cmpool_remove_round: 'Remove this round',
    mappools_add_event_btn: '➕ Add whole event',
    mappools_round_add_btn: '➕ This round',
    mappools_add_confirm: 'Add the {n} beatmap sets from "{name}" to your collection and create a category with that name?',
    mappools_add_done: 'Added "{name}" to your collection: {n} new sets, {cat} categories',
    mappools_mappack: 'Mappack',
    mappools_showcase: 'Showcase',
    mappools_empty: 'No mappool to show for this edition yet',
    mappools_load_fail: 'Failed to load the mappool, try again later',
    mappools_coverage: '{e} World Cup editions indexed · {n} maps · updated {t}',
    mappools_stats: '{r} rounds · {n} maps',
    mappools_copy_id: 'Copy ID',
    mappools_preview: 'Preview',

    pp_goal_tab: 'PP Goal', pp_goal_hint: 'Current {mode} total PP: {current}pp. Enter a target to see the minimum PP a new play needs.',
    pp_goal_placeholder: 'Target total PP', pp_goal_btn: 'Calculate', pp_goal_invalid: 'Please enter a valid target PP',
    pp_goal_achieved: '🎉 Already there!', pp_goal_result_label: 'New play needs at least',

    collection_db_btn_title: 'Export a collection.db to drop straight into osu!', collection_db_title: '📦 Export to osu! Collection',
    collection_compare_btn_title: 'Upload an old JSON backup to see what changed since then', collection_compare_title: 'Collection Diff',
    collection_compare_hint: 'Upload an old backup from the "Download collection as JSON" button to see what was added or removed compared to your current collection — this only compares, it never touches your current collection.',
    collection_compare_no_diff: 'Both collections are identical — no differences',
    collection_io_title: 'osu! Game Collections (import / export)',
    collection_io_import_hint: "Import from the game's collection.db (in your osu! folder) or a shared .osdb. Only adds sets you don't already have, and creates a category per collection name — nothing you already have is overwritten.",
    collection_io_import_btn: 'Choose a .db / .osdb file to import', collection_io_osdb_btn: 'Export .osdb',
    collection_io_osdb_done: '.osdb exported! Import it in-game with Collection Manager or osu!Stats',
    collection_io_importing: 'Importing beatmaps... {done}/{total}',
    collection_io_import_done: 'Import done: +{sets} sets, {cats} categories ({missed} couldn\'t be matched)',
    collection_io_bad_file: "Couldn't read that file — it isn't a valid collection.db or .osdb",
    collection_io_osdb_unsupported: 'That .osdb version isn\'t supported — re-export it from a newer Collection Manager',
    collection_db_hint: "Builds a collection.db your osu! client can read straight from your categories (including Favorites) — download it and drop it into your osu! folder. This replaces your existing collection.db, so if you want to keep what's already there, upload it below to merge first (same-named collections get overwritten, everything else stays untouched).",
    collection_db_merge_label: 'Merge with existing collection.db (optional)', collection_db_export_btn: 'Export collection.db',
    collection_db_empty: 'Your collection is empty — nothing to export', collection_db_fetching: 'Fetching beatmap info... {done}/{total}',
    collection_db_all_name: 'osu! Collection', collection_db_done: 'Export complete! Copy collection.db into your osu! folder', collection_db_done_partial: "collection.db downloaded, but {n} sets couldn't be looked up and are missing from it. Try exporting again later",

    stats_dashboard_btn_title: 'See star / mode / mapper breakdown charts', stats_dashboard_title: 'Collection Stats Dashboard',
    sd_total: "Sets collected", sd_diffs: "{n} difficulties", sd_avg: "Average stars", sd_avg_sub: "hardest diff of each set", sd_max: "Highest stars", sd_hours: "{n} h", sd_playtime: "To play it all", sd_playtime_sub: "longest diff of each set", sd_mappers_n: "mappers", sd_artists_n: "{n} artists", sd_star_colors: "osu! star colours", sd_star_tip: "{r}★: {n} sets", sd_top_artists: "Top artists", sd_top_mappers: "Top {n} mappers", sd_weeks: "Last {n} weeks", sd_other: "Other", sd_less: "Less", sd_more: "More", sd_best_day: "Busiest day {d}: {n} sets", sd_records: "Records", sd_hardest: "Hardest", sd_longest: "Longest", sd_fastest: "Fastest", sd_newest: "Newest",
    cc_title: "Collection card", cc_style_a: "Cover wall", cc_style_b: "Playlist", cc_style_c: "Card (portrait)", cc_download: "Download PNG", cc_my_collection: "My osu! collection", cc_osu_collection: "’s osu! collection", cc_users_collection: "{n}’s osu! collection", cc_sets_diffs: "sets · {n} difficulties", cc_sets: "sets", cc_n_sets: "{n} sets", cc_meta: "{n} sets · {h} h · avg {a}★", cc_artists: "artists", cc_recent: "Recently added", cc_stars_low: "Star rating  low ★", cc_stars_high: "★ high",
    yw_intro: "Your year in osu! collecting", yw_start: "Start", yw_mute: "Mute", yw_unmute: "Unmute", yw_total_pre: "In {year}, you collected", yw_total_post: "beatmap sets", yw_hours: "That's {h} hours of music", yw_month_pre: "Your biggest month was", yw_month_n: "{n} sets that month", yw_best_day: "Wildest day: {day}, with {n} sets in one day", yw_artists: "Your top artists this year", yw_mode_pre: "Your favourite mode", yw_mode_n: "{p}% of your sets, {n} in all", yw_stars_pre: "Your average star rating", yw_hardest: "The hardest map you collected", yw_langs: "You listened in {n} languages", yw_persona_pre: "So this year, you are…", yw_p_hard: "Star Chaser", yw_p_hard_why: "Average {a}★: only the hard ones make it in", yw_p_burst: "Collecting Spree", yw_p_burst_why: "One day you added {n} sets in a row", yw_p_artist: "{n} Devotee", yw_p_artist_why: "Nobody filled your collection like {n}", yw_p_mania: "Key Smasher", yw_p_mania_why: "Over half of your sets are mania", yw_p_taiko: "Drum Hero", yw_p_taiko_why: "Over half of your sets are taiko", yw_p_catch: "Fruit Catcher", yw_p_catch_why: "Over half of your sets are catch", yw_p_speed: "BPM Junkie", yw_p_speed_why: "Your median BPM is a blazing {n}", yw_p_night: "Night Owl", yw_p_night_why: "So many maps added after midnight", yw_p_anime: "Anime Playlist King", yw_p_anime_why: "Nearly half your collection is anime", yw_p_game: "Game Music Fan", yw_p_game_why: "Game soundtracks fill much of your collection", yw_p_edm: "EDM Addict", yw_p_edm_why: "Electronic music ruled your year", yw_p_rock: "Rock Soul", yw_p_rock_why: "Rock and metal packed your collection", yw_p_marathon: "Marathon Runner", yw_p_marathon_why: "Your maps average {m} minutes", yw_p_chill: "Chill Player", yw_p_chill_why: "Average {a}★: fun comes first", yw_p_world: "World Music Traveller", yw_p_world_why: "Your songs span so many languages", yw_p_all: "All-Round Collector", yw_p_all_why: "Every song, every map, everything", yw_sum_sets: "sets", yw_sum_hours: "hours of music", yw_again: "Watch again",
    stats_dashboard_empty: 'Your collection is empty — nothing to show yet', stats_dashboard_stars_title: 'Star rating distribution',
    stats_dashboard_modes_title: 'Mode split', stats_dashboard_mappers_title: 'Top 10 mappers',
    stats_dashboard_growth_title: 'Collection growth', stats_dashboard_growth_baseline: 'Already had',
    stats_dashboard_genre_title: 'Genre mix', stats_dashboard_bpm_title: 'BPM spread', stats_dashboard_length_title: 'Length spread',
    achievements_title: 'Achievements',
    ach_starter_name: 'Getting Started', ach_starter_desc: 'Add your first beatmap',
    ach_collector_200_name: 'Collector', ach_collector_200_desc: 'Reach 200 beatmaps',
    ach_collector_500_name: 'Master Collector', ach_collector_500_desc: 'Reach 500 beatmaps',
    ach_all_modes_name: 'All-Rounder', ach_all_modes_desc: 'Have at least one map in every mode',
    ach_favorites_10_name: 'Favorite Fan', ach_favorites_10_desc: 'Favorite 10 beatmaps',
    ach_polyglot_name: 'Polyglot', ach_polyglot_desc: 'Collect maps in 5+ languages',
    ach_practice_name: 'Practice Nerd', ach_practice_desc: 'Create a practice collection',
    ach_sharer_name: 'Sharer', ach_sharer_desc: 'Publish to the gallery',

    leaderboard_btn: 'Leaderboard', leaderboard_title: 'Tracked Players Leaderboard',

     
     
     
    mapper_not_found: "Couldn't find that osu! player — check the username",
     
    notif_achievement_new_title: '{n} earned a new medal', notif_achievement_detail: '{count} new medal(s) — click to view',
     
    resources_title: 'More osu! Resources', resources_hint: "A few community tools worth knowing about — no need to reinvent them here:",
    h1_bbcode: 'BBCode Editor', bbcode_note: 'Runs entirely in your browser — nothing is sent anywhere. Copy the result into your osu! profile/forum post editor.', bbcode_source: 'BBCode', bbcode_preview: 'Preview', bbcode_copy: 'Copy BBCode', bbcode_clear: 'Clear', bbcode_placeholder: 'Write your BBCode here…', bbcode_copied: 'Copied!',
    resource_group_find: 'Finding maps', resource_group_stats: 'Stats & tracking', resource_group_make: 'Skins & mapping',
    resource_osupps_desc: 'Another farm-map tracker — a good point of comparison',
    resource_maniatracker_desc: 'osu!mania rankings, score tracking and a dan-level estimator',
    resource_osutrack_desc: 'Long-term stat history — pp, rank and accuracy graphed over time',
    resource_osudaily_desc: 'Rank ↔ pp lookups and long-term rank history for every mode',
    resource_osekai_desc: 'Medal solutions and alternative rankings (badges, ranked maps, and more)',
    resource_osustats_desc: 'Counts your leaderboard placements — how many top-50s / top-100s you hold',
    resource_collectionmanager_desc: "Desktop collection editor, compatible with this site's collection.db export", resource_osuskinner_desc: 'Online skin builder',
    resource_mappersguild_desc: 'Guild system encouraging mapping of featured artists', resource_osuskills_desc: 'Unofficial per-skill player rating (aim / speed / acc)',
    nav_medals: 'Medals', medals_title: 'Medal Gallery',
    medals_hint: "After looking up a player, every osu! medal shows up here with theirs marked as earned (data from osekai.net)",
    medals_loading: 'Loading medal data...', medals_load_fail: 'Failed to load medal data, try again later',
    medals_earned_label: '{n} / {total} earned', medals_filter_all: 'All', medals_filter_earned: 'Earned', medals_filter_missing: 'Missing',
    medals_search_placeholder: 'Search medal names...', medals_empty: 'No matching medals', medals_rarity: '{p}% rarity',
    medals_need_lookup: 'Look up a player on the PP Lookup page first',
    grade_history_tab: 'Grade History', grade_history_need_lookup: 'Look up a player on the PP Lookup page first',
    grade_history_loading: 'Loading grade history...', grade_history_load_fail: 'Failed to load grade history, try again later',
    grade_history_note: "Data comes from the third-party tracker osu!Track — it can only show scores it happened to record, and isn't guaranteed to be complete (osu!'s own API has no full score history).",
    grade_history_empty: 'osu!Track has no records for this player in this mode',
    grade_history_filter_empty: 'No records match this grade',
    grade_history_filter_all: 'All',
    grade_history_truncated: 'Showing the latest {n} of {total}',
     
    
     
     
    
     
     
      
      
    

    fc_sim_btn: 'FC sim', fc_sim_btn_title: 'Estimate PP if this map were FC\'d',
    fc_sim_popover_title: 'PP if FC', fc_sim_loading: 'Calculating...', fc_sim_error: 'Calculation failed, please try again later',

    check_played_btn_title: "Mark which maps on this page you've played\nNeeds osu! login; checks your best score on each map", play_status_unplayed_title: "You haven't played this map yet (hardest difficulty)",

    play_status_played_title: 'You\'ve played this map, rank {rank}', play_status_fc_title: "You've FC'd this map, rank {rank}",

    local_db_btn_title: "Upload your osu!.db to mark which maps you already have\nosu! stable only, usually at %localappdata%\\osu!\\osu!.db",
    local_db_copy_path_title: "Copy the osu!.db path — paste it into the file picker's filename field to jump straight there\n%localappdata%\\osu!\\osu!.db",
    local_db_path_copied: "Path copied — paste it into the file picker's filename field",
    local_db_fail: "Couldn't read that file — make sure it's osu! stable's osu!.db",
    local_db_none: 'No beatmaps found in that file',
    local_db_done: 'Matched against your local database: {n} beatmapsets found',
    local_db_matched_title: 'Already in your local osu!.db',

    osu_dl_filter_all: "Downloaded: all", osu_dl_filter_have: "Downloaded ({n})", osu_dl_filter_missing: "Not downloaded ({n})", batch_dl_app_hint: "Saved to osu!’s Songs folder: if osu! is open it imports them right away, otherwise the next time you start it.",
    dcol_loading: "Reading your osu! collections…", dcol_running: "osu! is running: close it to write", dcol_closed: "osu! is closed, ready to write", dcol_summary: "{a} collections in osu! · {b} categories on the site", dcol_last: "Last written {when}", dcol_none: "Your osu! has no collection.db yet; writing creates one.", dcol_col_name: "Collection", dcol_col_site: "Site", dcol_col_state: "Status", dcol_only_site: "Only on the site", dcol_only_osu: "Only in osu! (kept)", dcol_more_site: "Site has {n} more", dcol_more_osu: "osu! has {n} more", dcol_same: "Same", dcol_tick: "Import “{name}”", dcol_open_btn: "Sync osu! collections", dcol_btn_title: "osu! collections: compare with your categories, import, or write into osu!", dcol_tick_all: "Tick all osu! collections", dcol_unknown: "{n} more difficulties aren’t on this computer (maps not downloaded)", dcol_import_btn: "← Import ticked from osu! ({n})", dcol_write_btn: "Write to osu! ({n}) →", dcol_delete_btn: "🗑 Delete from osu! ({n})", dcol_delete_confirm: "Delete these {n} collections from osu!?\n{list}\nOnly the lists go; the maps stay in osu!. A backup is made first.", dcol_delete_done: "Deleted {n} collections from osu!.", dcol_tick_hint: "Tick the collections or categories to work on: ticked ones in osu! can be imported or deleted, ticked ones on the site can be written to osu!.", dcol_need_close: "Close osu! first (it rewrites the collection file when it exits).", dcol_backups: "{n} backups", dcol_restore: "Restore", dcol_no_backups: "No backups yet (one is made before the first write)", dcol_write_confirm: "Write the site’s {n} categories into your osu! collections?\nSame-named collections are replaced by the site’s, the others are kept. A backup is made first.", dcol_write_done: "Written to osu! ({n} collections). Open osu! to see them.", dcol_write_fail: "Couldn’t write: {err}", dcol_restore_confirm: "Restore your osu! collections to the backup from {when}?\nThe current ones are backed up first.", dcol_restore_done: "Restored the backup from {when}.", dcol_manual: "Use files instead (import .db / .osdb, export)",

    pp_race_title: 'PP Race',

    nav_skin_screenshots: 'Skin Plaza',
    ssc_page_title: 'Skin Screenshot Plaza',
    ssc_page_hint: "Share real in-game screenshots of skins for others to browse — provide a download link or upload the .osk file (at least one) so others can actually get the skin.",
    ssc_upload_title: 'Share My Skin Screenshot',
    ssc_upload_name_placeholder: 'Skin name', ssc_upload_author_placeholder: 'Author (optional)', ssc_upload_url_placeholder: 'Download link',
    ssc_upload_link_or_file_hint: "Provide a download link, or upload the .osk file directly — at least one is required so others can get the skin (.osk capped at 2.5MB; use a link instead for larger skins).",
    ssc_osk_selected: 'Selected: {name}', ssc_osk_too_large: '.osk file exceeds the {limit}MB limit — use a download link instead',
    ssc_upload_btn: 'Publish Screenshot',
    ssc_search_placeholder: 'Search by skin name or author...',
    ssc_filter_all: 'All',
    ssc_mine_only: 'Only mine',
    ssc_login_required: 'Please log in with osu! first',
    ssc_name_required: 'Enter a skin name', ssc_image_required: 'Choose a screenshot', ssc_url_invalid: 'Download link must start with http:// or https://',
    ssc_link_or_file_required: 'Provide a download link or upload the .osk file (at least one)',
    ssc_uploading: 'Uploading...', ssc_upload_done: 'Screenshot published!', ssc_upload_fail: 'Upload failed',
    ssc_loading: 'Loading screenshot plaza...', ssc_load_fail: 'Failed to load screenshot plaza, please try again later',
    ssc_no_results: 'No screenshots match', ssc_empty: 'No one has shared a skin screenshot yet — be the first!',
    ssc_by_author: 'by {author}',
    ssc_download_link_title: 'Get skin', ssc_download_file_title: 'Download .osk',
    ssc_delete_btn_title: 'Delete this screenshot', ssc_delete_confirm: 'Delete this screenshot?', ssc_delete_done: 'Deleted', ssc_delete_fail: 'Delete failed',
    col_cat_search: "Search folders ({n})", col_cat_sort_order: "Order", col_cat_sort_name: "Name", col_cat_sort_count: "Size", col_cat_pinned: "Pinned", col_cat_all: "All folders", col_cat_pin: "Pin to the top", col_cat_unpin: "Unpin", col_cat_none: "No folders yet; add one with ⚙",
    site_update_title: "A new version is ready", site_update_now: "Update now", site_update_later: "Later", site_update_more: "See all {n} changes →",
    // 戰績卡 dialog (2026-12-13)
    stc_country_rank: "Country rank",
    stc_playtime: "Play time",
    stc_level: "Level",
    stc_copy: "📋 Copy image",
    stc_download: "⬇ Download",
    stc_copied: "Image copied: paste it anywhere",
    stc_copy_fail: "This browser can’t copy images; use Download instead",
    stc_making: "Making the image…",
    stc_no_plays: "No best scores in this mode yet",
    // 首頁 desktop-app strip (2026-12-13)
    home_app_title: "Hanabi for desktop is out",
    home_app_f1: "Maps go straight into osu! Songs",
    home_app_f2: "Reads your own replays and scores (stable / lazer)",
    home_app_f3: "Event scores handed in automatically",
    home_app_dl: "Free download",
    home_app_req: "Windows 10 / 11",
    home_app_warn: "If “Windows protected your PC” appears, click “More info” → “Run anyway” (the app isn’t code-signed yet)",
    home_app_win_only: "Windows only for now",
    home_app_hide: "Don’t show again",
    // 探索 › 圖的類型 (js/map-types.js): names and meanings of osu!'s user tags (osu! wiki Beatmap tags)
    nav_map_types: "Map types",
    mt_hint: "Browse maps by type: jumps, streams, tech… The types are the tags osu!(lazer) players vote for.",
    mt_sets: "{n} sets",
    mt_few: "Few players have tagged maps in this mode yet; the site's own estimate will be added later.",
    mt_voted_only: "Voted only",
    mt_guess_note: "Players have voted on few maps in this mode, so a program's estimates follow the voted ones. They can be wrong.",
    mt_guess_n: "{done} of {all} difficulties estimated so far; more are added every day.",
    mt_sort_plays: "Most played",
    mt_sort_favs: "Most favourited",
    mt_sort_ranked: "Newest",
    mt_sort_votes: "Most votes",
    mt_sort_stars_asc: "Stars: low to high",
    mt_sort_stars_desc: "Stars: high to low",
    mt_votes: "{n} {n|vote|votes}",
    mt_building: "The map pool is still growing: more maps are added every 6 hours, and some maps have no type yet.", mt_building_n: "The map pool is still growing: {done} of {all} sets checked ({pct}%), more added every 6 hours.",
    mt_stars_all: "All stars",
    mt_empty: "No maps for this choice.",
    mt_error: "Couldn't load, try again later.",
    mt_g_skill: "Skills",
    mt_g_jumps: "Jumps",
    mt_g_streams: "Streams",
    mt_g_tech: "Tech",
    mt_g_reading: "Reading",
    mt_g_sliders: "Sliders",
    mt_g_gimmick: "Gimmick",
    mt_g_rice: "Rice",
    mt_g_ln: "Long notes",
    mt_g_sv: "Scroll speed (SV)",
    mt_g_style: "Style",
    mt_g_other: "Other",
    mt_t_skillset_jumps: "Jumps",
    mt_d_skillset_jumps: "Notes spaced far apart: big cursor movements.",
    mt_t_skillset_streams: "Streams",
    mt_d_skillset_streams: "Runs of more than 9 fast notes in a row.",
    mt_t_skillset_alt: "Alt",
    mt_d_skillset_alt: "Rhythms that make you alternate keys, without being streams.",
    mt_t_skillset_tech: "Tech",
    mt_d_skillset_tech: "Tests uncommon skills.",
    mt_d_skillset_tech_m1: "Frequent complex snaps.",
    mt_d_skillset_tech_m3: "Frequent complex snaps.",
    mt_d_skillset_tech_m2: "Lots of 1/4 sliders, hypersliders and stacks.",
    mt_t_skillset_precision: "Precision",
    mt_d_skillset_precision: "Small circles (CS 6 and up): fine, precise aim.",
    mt_d_skillset_precision_m2: "Small fruits (CS 6 and up): fine, precise movement.",
    mt_t_skillset_reading: "Reading",
    mt_d_skillset_reading: "Note order or timing is hard to see.",
    mt_t_skillset_gimmick: "Gimmick",
    mt_d_skillset_gimmick: "Unusual gameplay that fits no common skill.",
    mt_t_skillset_speedjack: "Speedjack",
    mt_d_skillset_speedjack: "Short, fast jacks (notes on the same column).",
    mt_t_skillset_wristjack: "Wristjack",
    mt_d_skillset_wristjack: "Fast, dense chordjacks played with the wrist.",
    mt_t_jumps_sharp: "Sharp jumps",
    mt_d_jumps_sharp: "Sharp-angled movement.",
    mt_t_jumps_wide: "Wide jumps",
    mt_d_jumps_wide: "Wide-angled movement.",
    mt_t_jumps_linear: "Linear jumps",
    mt_d_jumps_linear: "Continuous movement along a line.",
    mt_t_jumps_triangles: "Triangles",
    mt_d_jumps_triangles: "Frequent triangle patterns.",
    mt_t_jumps_squares: "Squares",
    mt_d_jumps_squares: "Frequent square patterns.",
    mt_t_jumps_stars: "Stars",
    mt_d_jumps_stars: "Frequent star or pentagon patterns.",
    mt_t_jumps_back_and_forth: "Back and forth",
    mt_d_jumps_back_and_forth: "Back and forth between two spots.",
    mt_t_jumps_freeform: "Freeform jumps",
    mt_d_jumps_freeform: "Jumps without set shapes.",
    mt_t_jumps_cross_screen: "Cross-screen",
    mt_d_jumps_cross_screen: "Huge spacing, often across the whole playfield.",
    mt_t_jumps_stamina: "Jump stamina",
    mt_d_jumps_stamina: "Spaced jumps for a long time.",
    mt_t_streams_doubles: "Doubles",
    mt_d_streams_doubles: "Groups of 2 notes.",
    mt_t_streams_quads: "Quads",
    mt_d_streams_quads: "Groups of 4 notes.",
    mt_t_streams_bursts: "Bursts",
    mt_d_streams_bursts: "Groups of 5–9 fast notes.",
    mt_t_streams_stamina: "Stamina",
    mt_d_streams_stamina: "Dense rhythms for a long time.",
    mt_t_streams_speed: "Speed",
    mt_d_streams_speed: "Constant tapping at high BPM.",
    mt_t_streams_flow_aim: "Flow aim",
    mt_d_streams_flow_aim: "Fully continuous cursor movement.",
    mt_t_streams_spaced_streams: "Spaced streams",
    mt_d_streams_spaced_streams: "Streams with big spacing, notes not overlapping.",
    mt_t_streams_cutstreams: "Cutstreams",
    mt_d_streams_cutstreams: "Streams where some gaps are much bigger.",
    mt_t_tech_slider_tech: "Slider tech",
    mt_d_tech_slider_tech: "Unusual sliders: kicksliders, complex shapes.",
    mt_t_tech_aim_control: "Aim control",
    mt_d_tech_aim_control: "Speed or direction changes against natural movement.",
    mt_t_tech_finger_control: "Finger control",
    mt_d_tech_finger_control: "Complex rhythms that test your tapping.",
    mt_t_tech_complex_snap: "Complex snap",
    mt_d_tech_complex_snap: "Mixed or unusual snaps (1/6, 1/8…).",
    mt_t_tech_antiflow: "Antiflow",
    mt_d_tech_antiflow: "Direction and speed changes against natural movement.",
    mt_t_tech_flow: "Flow",
    mt_d_tech_flow: "Natural, intuitive movement.",
    mt_t_tech_hyperwalks: "Hyperwalks",
    mt_d_tech_hyperwalks: "Hyperdashes you must walk, or you overshoot.",
    mt_t_tech_jump: "Dash jumps",
    mt_d_tech_jump: "Constant 1/2 dashes or hyperdashes.",
    mt_t_tech_wiggles: "Wiggles",
    mt_d_tech_wiggles: "Quick direction changes.",
    mt_t_tech_technical_hybrid: "Technical hybrid",
    mt_d_tech_technical_hybrid: "Technical rice mixed with long notes.",
    mt_t_reading_overlaps: "Overlaps",
    mt_d_reading_overlaps: "Overlapping notes hide the order.",
    mt_t_reading_perfect_stacks: "Perfect stacks",
    mt_d_reading_perfect_stacks: "Notes stacked exactly on top of each other.",
    mt_t_reading_visually_dense: "Visually dense",
    mt_d_reading_visually_dense: "Many notes on screen at once.",
    mt_t_sliders_low_sv: "Low SV",
    mt_d_sliders_low_sv: "Lots of slow scroll or slider speed.",
    mt_t_sliders_high_sv: "High SV",
    mt_d_sliders_high_sv: "Lots of fast scroll or slider speed.",
    mt_t_sliders_complex_sv: "Complex SV",
    mt_d_sliders_complex_sv: "Big slider speed changes that test reading and aim.",
    mt_d_sliders_complex_sv_m1: "Big scroll speed changes that test reading.",
    mt_d_sliders_complex_sv_m3: "Big scroll speed changes that test reading.",
    mt_t_sliders_complex_slidershapes: "Complex slider shapes",
    mt_d_sliders_complex_slidershapes: "A wide variety of slider designs.",
    mt_t_gimmick_2b: "2B",
    mt_d_gimmick_2b: "Two or more objects at the same time.",
    mt_t_gimmick_circle_only: "Circles only",
    mt_d_gimmick_circle_only: "Uses circles only.",
    mt_t_gimmick_slider_only: "Sliders only",
    mt_d_gimmick_slider_only: "Uses sliders only.",
    mt_t_gimmick_ninja_spinners: "Ninja spinners",
    mt_d_gimmick_ninja_spinners: "Very short spinners.",
    mt_t_gimmick_storyboard: "Storyboard",
    mt_d_gimmick_storyboard: "The storyboard changes how the map plays.",
    mt_t_gimmick_video: "Video",
    mt_d_gimmick_video: "Patterns closely follow the background video.",
    mt_t_gimmick_memory: "Memory",
    mt_d_gimmick_memory: "Built around memorising.",
    mt_t_gimmick_playfield_constraint: "Playfield constraint",
    mt_d_gimmick_playfield_constraint: "Objects only in part of the playfield.",
    mt_t_gimmick_aspire: "Aspire",
    mt_d_gimmick_aspire: "Uses glitches for effects otherwise impossible (from the Aspire contest).",
    mt_t_gimmick_ln_inverse: "LN inverse",
    mt_d_gimmick_ln_inverse: "Holds and releases in quick succession (inverse).",
    mt_t_gimmick_delay: "Delay",
    mt_d_gimmick_delay: "High-snap streams following the song's delay effect.",
    mt_t_gimmick_no_hyperdashes: "No hyperdashes",
    mt_d_gimmick_no_hyperdashes: "No hyperdashes even where the difficulty allows them.",
    mt_t_gimmick_long_sliders: "Long sliders",
    mt_d_gimmick_long_sliders: "Long sliders: mostly juice drops and droplets.",
    mt_t_style_jumpstream: "Jumpstream",
    mt_d_style_jumpstream: "Streams with 2-note chords.",
    mt_t_style_handstream: "Handstream",
    mt_d_style_handstream: "Streams with 3-note chords.",
    mt_t_style_quadstream: "Quadstream",
    mt_d_style_quadstream: "Streams with 4-note chords.",
    mt_t_style_chordstream: "Chordstream",
    mt_d_style_chordstream: "Streams mixing chords of different sizes.",
    mt_t_style_chordjack: "Chordjack",
    mt_d_style_chordjack: "Evenly spaced chords repeating on the same columns.",
    mt_t_style_longjack: "Longjack",
    mt_d_style_longjack: "Long chains of notes on the same column.",
    mt_t_style_mixed_rice: "Mixed rice",
    mt_d_style_mixed_rice: "Several rice patterning styles.",
    tv_title: "What type is this map?",
    tv_add: "Vote for another",
    tv_login: "Sign in with osu! to vote",
    tv_login_first: "Sign in with osu! to vote",
    tv_none: "No votes yet. What do you think?",
    tv_few: "Counts from {n} votes",
    tv_counts: "This type counts",
    tv_owner: "Picked by the site owner after playing it, until a type reaches {n} votes",
    tv_guess: "Estimate",
    tv_guess_tip: "Estimated by a program from the map itself, so it can be wrong. If it looks right, press to vote for it",
    tv_osu: "Voted on osu!",
    tv_osu_tip: "Votes players cast in osu! itself; they don't count toward the votes here. If you agree, press to vote here too",
    tv_off: "This map has no such part, so votes for it don't count",
    tv_pick: "Which types is it? Pick up to {n}; press again to take one back",
    tv_max: "Up to {n} types a map",
    tv_fail: "Your vote was not sent, please try again",
    tv_t_streams_speed: "Fast streams",
    tv_t_sliders_high_sv: "High SV",
    tv_t_sliders_complex_sv: "Complex SV",
    tv_t_style_symmetrical: "Symmetrical",
    tv_t_style_grid_snap: "Grid snap",
    tv_d_style_symmetrical: "Often mirrors its patterns left-right, up-down or diagonally.",
    tv_d_style_grid_snap: "Objects sit neatly on a square grid.",
    mt_t_style_dump: "Dump",
    mt_d_style_dump: "Groups of notes for a sound's intensity, not one note per sound.",
    mt_t_style_ln_coordination: "LN coordination",
    mt_d_style_ln_coordination: "Holding several long notes while hitting other notes.",
    mt_t_style_ln_density: "LN density",
    mt_d_style_ln_density: "Dense long note streams without breaks.",
    mt_t_style_ln_mixed: "LN mixed",
    mt_d_style_ln_mixed: "Several long note patterning styles.",
    mt_t_style_ln_release: "LN release",
    mt_d_style_ln_release: "Long notes ending at varied times.",
    mt_t_style_generic_hybrid: "Generic hybrid",
    mt_d_style_generic_hybrid: "Straightforward rice mixed with long notes.",
    mt_t_style_double_bpm: "Double BPM",
    mt_d_style_double_bpm: "Plays at double the shown BPM.",
    mt_t_style_mono_heavy: "Mono-heavy",
    mt_d_style_mono_heavy: "Lots of same-colour runs.",
    mt_t_style_finisher_heavy: "Finisher-heavy",
    mt_d_style_finisher_heavy: "Many finishers or unusual use of them.",
    mt_t_style_tnt: "TnT style",
    mt_d_style_tnt: "Imitates Taiko no Tatsujin charts.",
    mt_t_expression_simple: "Simple",
    mt_d_expression_simple: "Accessible, straightforward design.",
    mt_t_expression_difficulty_spike: "Difficulty spike",
    mt_d_expression_difficulty_spike: "A sudden, big jump in difficulty somewhere.",
    // 每日轉蛋 (js/gacha.js)
    nav_gacha_section: "Gacha",
    gacha_deco: "Decorate", gacha_done: "Done", gacha_s_room: "Room", gacha_s_rug: "Rug", gacha_s_left: "Left", gacha_s_mid: "Middle", gacha_s_right: "Right", gacha_s_wall: "Wall",
    gacha_s_top: "Ceiling", gacha_inuse: "In use", gacha_other: "On the other side", gacha_owned: "Owned", gacha_trying: "Trying:", gacha_short: "{n} coins short", gacha_buy: "Buy", gacha_hint_room: "Click to try it out; buy it if you like it.",
    gacha_hint: "Click to try it out, click again to put it away.", gacha_i_plain: "Pink room", gacha_i_arcade: "Arcade", gacha_i_washitsu: "Tatami room", gacha_i_city: "Fireworks night", gacha_i_space: "Space station", gacha_i_sakura: "Cherry garden", gacha_i_candy: "Candy house",
    gacha_i_cabin: "Snowy cabin", gacha_i_aquarium: "Under the sea", gacha_i_rugpink: "Round rug", gacha_i_rugcheck: "Checkered rug", gacha_i_rugcircle: "Hit circle rug", gacha_i_rugstar: "Starry rug", gacha_i_rugvinyl: "Vinyl rug", gacha_i_rugpaw: "Paw rug",
    gacha_i_rugrainbow: "Rainbow rug", gacha_i_plant: "Potted plant", gacha_i_balls: "Capsule pile", gacha_i_lamp: "Floor lamp", gacha_i_speaker: "Loudspeaker", gacha_i_fruits: "Fruit basket", gacha_i_keys: "Four-key pad", gacha_i_drum: "Taiko drum",
    gacha_i_vending: "Drinks machine", gacha_i_cabinet: "Arcade cabinet", gacha_i_cactus: "Cactus", gacha_i_beanbag: "Bean bag", gacha_i_snowman: "Snowman", gacha_i_tablet: "Pen tablet", gacha_i_guitar: "Guitar", gacha_i_popcorn: "Popcorn machine",
    gacha_i_turntable: "DJ deck", gacha_i_fishtank: "Fish tank", gacha_i_rocket: "Rocket", gacha_i_piano: "Piano", gacha_i_clock: "Clock (keeps time)", gacha_i_neonstar: "Neon star", gacha_i_poster: "Poster of your best pull", gacha_i_neonname: "HANABI neon sign",
    gacha_i_moon: "Moon window", gacha_i_darts: "Dartboard", gacha_i_neonnote: "Neon note", gacha_i_neonrainbow: "Neon rainbow", gacha_i_records: "Vinyl records", gacha_i_equalizer: "Equalizer", gacha_i_fairy: "Fairy lights", gacha_i_stars: "Hanging stars",
    gacha_i_lantern: "Paper lanterns", gacha_i_disco: "Disco ball", gacha_i_bunting: "Bunting", gacha_i_balloons: "Balloons", gacha_i_clouds: "Clouds", gacha_i_cranes: "Paper cranes", gacha_i_petals: "Falling petals", gacha_i_snow: "Falling snow",
    gacha_vote_q: "Which tier does this map deserve?", gacha_vote_n: "Thanks! {n} of {m} votes; then it gets its tier", gacha_vote_tier: "Voted tier: {r} ({n} votes)",
    nav_gacha: "Daily Gacha",
    gacha_sub: "{n} coins for every day you visit, {c} a turn: each capsule holds a map picked for you",
    gacha_have: "you have {n} coins",
    gacha_turn: "Turn!",
    gacha_empty: "Out of coins: {n} more in {h} h",
    gacha_machine: "Machine",
    gacha_shelf: "My gacha shelf",
    gacha_shelf_hint: "Click one to take it out",
    gacha_open: "Click to open!",
    gacha_new: "New!",
    gacha_back: "back",
    gacha_put: "Put on my shelf",
    gacha_surprise: "Surprise",
    gacha_gift: "daily coins",
    gacha_login: "Sign in with osu! to play",
    gacha_login_sub: "{n} coins every day. Coins and shelf belong to your account, the same on phone and computer.",
    gacha_fail: "The machine did not answer, please try again",
    gacha_retry: "Try again",
    gacha_nogl: "This browser cannot show 3D, so the machine will not open.",
    gacha_sound: "Sound",
    gacha_r0: "Common",
    gacha_r1: "Bronze",
    gacha_r2: "Silver",
    gacha_r3: "Gold",
    gacha_r4: "Diamond",
    gacha_r5: "Rainbow",
    gacha_sign_card: "Which map is it today?",
    gacha_sign_turn: "1 turn",
    gacha_sign_coins: "{n} coins",
    gacha_sign_day: "+{n} a day",
    gacha_sign_a: "Turn the knob",
    gacha_sign_b: "Take it out ↙",
    // end gacha
};
