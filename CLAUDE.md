# Hanabi (osu! site, called osu! 歌曲收藏 until 2026-12) — working notes for Claude

## Layout and UI

- **Everything important must be visible without scrolling to the bottom.**
  Design each page, panel and dialog so its key information fits one screen
  on a computer (about 1920×1080). Prefer two columns, compact rows,
  side-by-side comparisons and tabs over long vertical stacks. When a list
  is long (leaderboards, score history), show it compactly (several columns,
  one-line rows, pagination or a list that scrolls inside its own box)
  instead of making the whole page longer. Check this before showing a design.
- Check every language (9 locales in `js/i18n/` + zh-Hans made at build; Polish falls back to English):
  German, Spanish, French, Polish and
  Russian labels run much wider than Chinese. No text may overflow or be cut.
  `node scripts/i18n-check.mjs` (also run by the build) lists missing sentences and {placeholders}
  per language; a new language goes into every list it names plus bgm/intro/feedback/worker lists.
- Phones get one column; check about 390px wide too.
- The event page (js/event/) writes text as `L(繁中, English)`. Other languages come from
  `scripts/event-i18n/<lang>.json`, keyed by the Traditional sentence (zh-Hans is made by OpenCC;
  hand fixes in `scripts/event-i18n/zh-Hans.json`). After changing any event text, run
  `node scripts/event-i18n.mjs`: it lists sentences each language lacks or that are out of date.
  Fill them in the same turn. A missing one shows in English.
- Images: use covers in the shape they are shown at, at 2x resolution
  (`card@2x`, `slimcover@2x`, `cover@2x`), never a small cover stretched.

## Working with the user

- The user decides visually: show a working sample (screenshot or a live
  localhost tab) before asking whether to ship. For bigger layout changes,
  offer two or three options with previews.
- When there are layout options to compare, open them side by side in ONE tab
  (a comparison page, e.g. under _event-test/) so the user can compare and choose
  there; don't spread them across tabs or only in separate screenshots.
- **3D is designed in Blender (owner's rule, 2026-12-27).** Anything 3D (rooms, furniture, machines, trophies,
  openings…) is modelled, lit and textured in Blender, not put together from three.js shapes in code. Render it, open
  it in a browser tab so the owner sees how it looks, and get the owner's OK before it goes into the site.
  Blender 5.3: `"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b --factory-startup -P script.py -- args`.
- Reply in Traditional Chinese.
- Keep the notes current as you go: when something is decided, learned or
  finished, update the memory files (the plan / checklist, the skin and
  replay references) and, for lasting rules, this file, in the same turn.
  The user starts new sessions with /clear and should not have to explain
  again. Start a session from the plan file linked first in MEMORY.md.
- Every deploy with a change visitors or bot users notice adds it to the update log
  (js/site-changelog-data.js SITE_CHANGELOG, 9 languages; kind: 'bot' for the Discord bot) in
  the same deploy. The bot posts new entries to #my-website-update-inform by itself; nothing in the
  log means nothing is posted (missed 12-10 to 12-11, the owner noticed).
- Ask before every merge / push / deploy, including follow-up fixes.
  Work on a feature branch, fast-forward `main`. Deploy is
  `npm run build` then `npx --yes wrangler@4.162.0 deploy`; pushing does not
  deploy.

## Assets and licences

- Do not reuse osu-web artwork (AGPL; this repo is public with no licence).
- ppy/osu-resources (CC BY-NC 4.0) is fine with credit; the site stays
  non-commercial. So are images from ppy/osu-wiki (same licence), e.g. stable's
  default mod icons in assets/osu-resources/mods-stable/. Credit lives on the 資源 page and in
  `assets/osu-resources/README.md`.

## Replay player (js/replay/*)

- 遊戲畫面 should look and sound like osu!stable. The sources are the osu!
  wiki skinning pages and osu!lazer's legacy-skin code (ppy/osu,
  `*/Skinning/Legacy/*`), which rewrites stable. Check them before guessing.
  Then compare with the user's own stable recordings (~/osu-錄影/<Mode> Replay in the user folder, outside OneDrive since 2026-12-10).
- A blank (1×1) skin file hides that part. Only a missing file falls back to
  the default in assets/osu-resources/skin-legacy.
- Testing a skin: `replayApplySkinFile(f, false)` still makes it the mode's
  current skin. Put the user's skin back afterwards
  (`replaySkin.saveSkin(file, name, mode)`).
- Never commit the `DEBUG-LOCAL` line in js/replay/player.js.
- Test the custom HUD (js/replay/hud.js) with empty storage and a non-Chinese
  site language too (fresh origin http://127.0.0.1:8080): visitors start there.
- The replay has two views only: 遊戲畫面 and 自訂 (資訊模式 was removed 2026-12-04;
  new visitors and old 'info' prefs get 自訂). The custom HUD's presets must keep
  parts off the play area in every mode (osu!/catch field, mania stage, taiko lane and
  mascot) and off each other. Check with `_replay-test/overlap.js` (`__overlap(__PRESETS)`)
  in all four modes, one tab at a time, at a wide window and at 16:9 (`_replay-test/wide.html`).

## Desktop app (desktop/)

- Electron. The window shows the website itself (live site; `npm run dev` in
  desktop/ loads http://localhost:8080), so features are still built in the
  site's js/. The app only adds `window.osuDesktop` (desktop/preload.js), a
  bridge to the visitor's own osu! folder; site code must keep working
  without it.
- The bridge reads only, and only inside the osu! folder, and answers only the
  site's origin. The one exception (approved 2026-12-05): a beatmap .osz the
  visitor downloads in the app is saved into Songs; if osu! is running the app
  opens it with osu! (like a double-click), a batch download only at the end.
  osu!'s own files are never changed by that. Anything that writes to osu! files
  (collection.db) needs a backup first and osu! closed.
- osu!lazer (step 6, 2026-12-05): never open or write lazer's own client.realm. The app copies it
  into its own folder and opens only the copy, read-only (npm `realm`). Lazer collections are
  import-only on the site. A .osz meant for lazer waits in `<app data>/lazer-inbox` and is handed to
  lazer's own exe while lazer runs (lazer imports it); stable and lazer are both `osu!.exe`, told
  apart by program path. Don't test the hand-over with a set lazer lacks without asking: it imports
  into the user's real lazer.
- The app has its own browser storage: a visitor's collection reaches it by
  signing in with osu! (cloud sync), not from Chrome.
- Test it through remote debugging: start with `--remote-debugging-port=9333`.
- osu! sign-in never runs inside the app window (osu!'s Cloudflare check fails
  there, also without remote debugging): the app opens it in the visitor's
  browser with a one-time nonce, app-login.html hands it back through
  `osu-collection://`. Never try to get past that check.
- Releasing the app (ask the owner first, every time): bump desktop/package.json version, `npm run dist` in
  desktop/, write desktop/release-notes/<version>.md (Chinese, a line `---`, English), then
  `npm run app:release` (`--dry` to preview). It makes the GitHub release (installed apps update from it) and the
  bot posts the notes in "Have Fun !" #my-website-update-inform only (not #announcement).
